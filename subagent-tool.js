/**
 * Team-workflow delegation tool: one `subagent` tool instance over one
 * `ctx.subagents` provider. The call selects a team role preset through
 * `agent_preset`; the child's model comes from the Host role settings service
 * (`teamWorkflowModels`, see ./index.js) when it is present — never from tool
 * arguments. Without that service the role inherits the parent's model.
 *
 * Mounted by the `team-lead` preset as the row `tool-team-subagent`
 * (package export `dsh-team-workflow/subagent-tool`).
 */
import z from '@deepseek-ai/schemastery';
import { ToolArgsError, ToolContextUnavailableError, defineTool } from '@deepseek-ai/dsh-tools';
import { assertSubagentMaxDepth, delegationDepthOf } from '@deepseek-ai/dsh-subagent';
import { DELEGATABLE_ROLES } from './lib/route.js';

export const name = 'team-workflow-subagent-tool';
export const inject = ['subagents', 'tools', 'systemPrompt'];

export const Config = z.object({
  provider: z
    .string()
    .default('spawn')
    .description('Name of the `ctx.subagents` provider this tool delegates through (in-process spawn only: the tool needs agentPreset and agentOptions support).'),
  toolName: z.string().default('subagent').description('Model-facing tool name; must be unique in the preset scope.'),
  defaultPreset: z
    .string()
    .default('team-coder')
    .description('Team role preset used when a call omits `agent_preset`; must be one of the delegatable team roles.'),
  maxDepth: z
    .union([z.natural().max(Number.MAX_SAFE_INTEGER), z.const('provider-managed')])
    .description('Absolute delegation-depth cap; omitted reads the Host `subagent.maxDepth` setting. `provider-managed` leaves the budget to the provider.'),
});

/** Guidance section shared with other delegation tools. */
const DELEGATION_SECTION = 'tool:subagent';

/** Tool wording for a fresh child that does not inherit this conversation. */
const DESCRIPTION =
  'Delegate a self-contained task to a subagent (a separate agent that works in its own context) to offload focused, independent work — research, a scoped implementation, an analysis — so it does not consume this conversation\'s context. The subagent returns its result, not its intermediate steps. The call selects a team role through `agent_preset` (default: the configured default role). The child\'s model is chosen by the Host role settings, not by a tool argument; do not pass provider or model fields.';

const PROMPT_DESCRIPTION =
  'The complete, self-contained task for the subagent. It does not share this conversation\'s context, so include everything it needs.';

/**
 * Install the team delegation tool for one provider.
 * The tool exists exactly while its provider does.
 * @param ctx - Context carrying `subagents`, `tools`, and `teamWorkflowModels`.
 * @param config - validated delegation-tool configuration.
 */
export function apply(ctx, config) {
  const providerName = config.provider ?? 'spawn';
  const toolName = config.toolName ?? 'subagent';
  const defaultPreset = config.defaultPreset ?? 'team-coder';

  if (!DELEGATABLE_ROLES.includes(defaultPreset)) {
    throw new Error(`tool-team-subagent: defaultPreset "${defaultPreset}" must be one of: ${DELEGATABLE_ROLES.join(', ')}`);
  }
  if (config.maxDepth !== 'provider-managed') assertSubagentMaxDepth(config.maxDepth);

  /** Reject providers that cannot honor preset selection, role model routes, or the depth cap. */
  function assertSubagentProvider(subagentProvider) {
    if (!subagentProvider.capabilities?.agentPreset || subagentProvider.inheritsParentContext) {
      throw new Error(`tool-team-subagent: provider "${subagentProvider.name}" does not support independent agent preset selection`);
    }
    if (!subagentProvider.capabilities?.agentOptions) {
      throw new Error(`tool-team-subagent: provider "${subagentProvider.name}" does not support child agentOptions, which the role model settings require`);
    }
    const maxDepth = ctx.subagents.resolveMaxDepth(config.maxDepth);
    if (maxDepth !== undefined && !subagentProvider.capabilities?.depthLimit) {
      throw new Error(`tool-team-subagent: provider "${subagentProvider.name}" cannot enforce maxDepth (no depthLimit capability) — set maxDepth: 'provider-managed' to leave the recursion budget to the provider`);
    }
  }

  let mounted;

  function mount(subagentProvider) {
    assertSubagentProvider(subagentProvider);
    const continuable = subagentProvider.continuable === true;
    const definition = defineTool({
      name: toolName,
      host: 'independent',
      guidance: {
        section: DELEGATION_SECTION,
        order: 'TOOL_SUBAGENT',
        retirement: 'The subagent delegation tools are no longer available. Their instructions no longer apply.',
        text: (available) =>
          `Start independent delegations with ${available.map((tool) => `\`${tool}\``).join(' or ')} together in one assistant message and continue useful work while they run. The concurrency limit of all the subagents is ${ctx.subagents.maxActiveSubagents}. When only waiting for their results remains, end your turn instead of sleeping or polling; the next result starts a new turn. Collect the subagent results required to complete the task before giving the user a final answer.\n\nBash, formatters, code generators, and scripts can overwrite concurrent edits without conflict detection; coordinate their changes explicitly. The agent integrating the work must review the final diff and run relevant tests.`,
      },
      description:
        DESCRIPTION +
        ' This tool starts an independently managed subagent and immediately returns its name. If you are still online when it finishes, the runtime automatically delivers its completion notice. The notice includes the final answer unless the child sent you a message just before finishing.' +
        (continuable
          ? ' Use `send_message` to steer it while running or continue its conversation after it finishes.'
          : ' This backend does not accept follow-up messages.'),
      parameters: {
        description: {
          type: 'string',
          required: true,
          description: "A short (3-5 word) description of the delegated task, for display. Use the language of the user's current request.",
        },
        name: {
          type: 'string',
          description:
            'Optional short name for the subagent, unique among the subagents you create: lower-case letters, digits, and hyphens, starting with a letter, at most 32 characters; lead is reserved for the root agent. Omitted names default to agent-1, agent-2, and so on.',
        },
        prompt: {
          type: 'string',
          required: true,
          description: PROMPT_DESCRIPTION,
        },
        agent_preset: {
          type: 'string',
          enum: [...DELEGATABLE_ROLES],
          description: `Team role preset for this child. Omit to use "${defaultPreset}".`,
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            kind: {
              type: 'string',
              required: true,
              const: 'activation',
            },
            name: {
              type: 'string',
              required: true,
            },
          },
        },
        render: (_args, value) => [
          {
            type: 'text',
            text: `started subagent ${value.name}`,
          },
        ],
        presentationMeta: (_args, value) => ({
          kind: value.kind,
          name: value.name,
        }),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const parent = exec.agent;
        if (parent === undefined) {
          throw new ToolContextUnavailableError('team subagent tool requires a calling agent (exec.agent was undefined)');
        }
        const preset = args.agent_preset ?? defaultPreset;
        if (!DELEGATABLE_ROLES.includes(preset)) {
          throw new ToolArgsError([`agent_preset must be one of: ${DELEGATABLE_ROLES.join(', ')}`]);
        }
        // The role-model settings service is optional: without it the role inherits the model.
        const service = ctx.get('teamWorkflowModels');
        // A malformed Host setting throws here and surfaces as an errored tool result.
        const route = service === undefined ? undefined : service.routeFor(preset);
        if (route !== undefined) {
          // Validate the route before starting the child so an unknown provider/model
          // gives a readable tool error instead of a generic subagent-service failure.
          const llm = ctx.get('llm');
          if (llm && typeof llm.resolveModelInfo === 'function') {
            try {
              await llm.resolveModelInfo(route.provider, route.model, exec.signal);
            } catch (error) {
              throw new Error(
                `team subagent tool: role "${preset}" has an unavailable model route "${route.provider}/${route.model}": ${
                  error instanceof Error ? error.message : String(error)
                }`,
              );
            }
          }
        }
        const maxDepth = ctx.subagents.resolveMaxDepth(config.maxDepth);
        exec.signal?.throwIfAborted?.();
        const activation = await ctx.subagents.startActivation({
          provider: providerName,
          label: args.description,
          ...(args.name === undefined ? {} : { name: args.name }),
          prompt: [{ type: 'text', text: args.prompt }],
          parent,
          agentPreset: preset,
          ...(route !== undefined ? { agentOptions: { provider: route.provider, model: route.model } } : {}),
          ...(maxDepth !== undefined ? { maxDepth } : {}),
          signal: exec.signal,
          delivery: 'parent',
        });
        return { kind: 'activation', name: activation.name };
      },
    });
    mounted = {
      subagentProvider,
      definition,
      disposeTool: ctx.effect(() => ctx.tools.register(definition)),
    };
  }

  ctx.on('subagent/provider-added', (subagentProvider) => {
    if (subagentProvider.name !== providerName) return;
    assertSubagentProvider(subagentProvider);
    if (mounted === undefined) mount(subagentProvider);
  });
  ctx.on('subagent/provider-removed', (removedName) => {
    if (removedName !== providerName || mounted === undefined) return;
    mounted.disposeTool();
    mounted = undefined;
  });

  const present = ctx.subagents.getProvider(providerName);
  if (present !== undefined) mount(present);
  else ctx.logger?.info?.(`subagent provider "${providerName}" not registered yet; the "${toolName}" tool will register when it appears`);

  // Depth context wording, ported from @deepseek-ai/dsh-tool-subagent.
  ctx.systemPrompt.context({
    name: `tool:${toolName}:depth`,
    order: ctx.systemPrompt.getContextOrder('SUBAGENT_DELEGATION'),
    text: (context) => {
      if (context.agent === undefined || mounted === undefined) return '';
      const maxDepth = ctx.subagents.resolveMaxDepth(config.maxDepth);
      if (maxDepth === undefined) return '';
      const depth = delegationDepthOf(context.agent);
      if (depth < maxDepth) return '';
      return `Delegation depth for \`${toolName}\`: current ${depth}, maximum ${maxDepth}, remaining levels 0. Do not call \`${toolName}\` at this depth; carry out the work directly.`;
    },
  });
}
