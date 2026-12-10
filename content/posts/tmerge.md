---
title: "TMerge: Serializable Execution for Concurrent AI Agents at Parallel Speed"
date: 2026-12-08
draft: false
hideToc: false
tags: ["Sys for ML", "CUAs", "Agents"]
summary: "
Agents increasingly work side by side, with each other and with people, on one live computer.
Forking that workspace so each agent gets a private copy is now cheap; the hard part is *merging*
the copies back. We built **TMerge**, which merges an agent's work by re-running its cheap tool calls
on the latest workspace while reusing its expensive model calls wherever their inputs are unchanged.
Across 40 task groups from five benchmarks, TMerge is **32% faster than serial execution** and up to
**61% faster than existing approaches**, while staying as correct as running the tasks one at a time.
<br/><br/>
[Read More...](https://mlsys.wuklab.io/posts/tmerge/)
"

---
Author: Yiying Zhang and Yutong Huang

**TLDR**: People increasingly want several AI agents working at once on one live computer, often
alongside themselves. Sharing the live workspace is fast but unsafe, and running tasks one at a time is
safe but slow. Forking the workspace so each agent gets a private copy is now cheap with
[TClone](https://mlsys.wuklab.io/posts/tclone/); the missing piece is *merging* the forks. We built
**TMerge**, which merges a branch through *validated replay*: it re-runs the branch's cheap tool calls on
the latest workspace and reuses every recorded model reply whose input comes out unchanged. Across 40 task
groups from five benchmarks, TMerge is **32% faster than serial execution** and **42% faster than
optimistic concurrency control**, succeeds as often as serial execution, and needs no changes to
harnesses or applications. The paper is on [arXiv](https://arxiv.org/abs/2612.14219), and the code is open source on
[GitHub](https://github.com/WukLab/merge4agent).

## Many Agents, One Live Workspace

Agent harnesses such as Claude Code and Codex now act on a user's whole computer: terminals, browsers,
office documents. As they improve, we want more of them at once. A person keeps editing a slide deck
while an agent adds slides; teammates' assistants update one shared calendar; an orchestrator splits a
job across agents without knowing which records each part will touch. These tasks run for minutes to
hours, and their state lives inside running applications, not just in files.

Today's options each give something up:

- **Share the live workspace.** Fast, but one task can change what another sees between choosing an
  action and executing it. In our AppWorld runs, sharing fails nearly a third of the runs in which one
  task's answer depends on another's write.
- **Run one task at a time.** Correct, but every task waits for all the model calls before it.
- **Copy the files**, as with git worktrees. This cannot isolate a running application or a document a
  person is still editing, and it merges results only as text.

With TClone, forking a *live* workspace, processes and memory included, takes a second or less, so each
task can run on a private fork, which we call a *branch*. The open question is how to merge branches
back, correctly and for any application.

## Why Classic Concurrency Control Fits Agents Poorly

Two-phase locking (2PL) and agent protocols such as [CoAgent](https://arxiv.org/abs/2606.15376) order
conflicting branches on the live workspace, so one branch waits while another holds it across minutes of
model calls, and CoAgent needs tool-specific undo actions. Optimistic concurrency control (OCC) runs
branches freely but throws a stale branch away and reruns all of its model calls.

Agents differ from database transactions in three ways:

1. **Tool calls don't declare what they touch.** A click or shell command can read and write anything,
   so there are no read and write sets to lock or check.
2. **Thinking costs far more than doing.** The median model call takes 7 to 247 times as long as the
   median tool call across five benchmarks. Re-running a tool call is cheap; re-running a model call is not.
3. **A model call depends only on its input**: the user's request, the harness's context, and
   observations such as a screenshot or an API result. Observations show a narrow slice of the
   workspace, and many changes leave them untouched. After applying one task's changes and re-running
   another's tool calls, every model request is unchanged in all WebArena runs and in about four of five
   OSWorld and AppWorld runs.

So: **re-execute the cheap actions, and reuse the expensive thinking wherever its input is unchanged.**

## Validated Replay

Each branch first runs to completion on its own fork; we call that run its *draft*. TMerge records every
tool call with its result and every model request with its reply. To merge, it adopts one branch's
result as the new *head*, the latest committed workspace, and **replays** the other branch on it:
re-running the branch's tool calls rebuilds each of its model requests from what the head actually
returns. If a rebuilt request is identical to the recorded one, the recorded reply is still valid, so
TMerge reuses it without calling the model. From the first request that differs, TMerge calls the model
again. As with prefix caching in LLM serving, reuse must match from the start, since each request carries
the full history before it.

Validated replay needs no read or write sets and no undo actions. Every effect comes from real execution
on the head, so the workspace always holds a state that running the branches one at a time could have
produced.

{{< tmerge/architecture >}}
<p align="center"><em>TMerge's architecture, step by step (Figure 3 in the paper). Each branch runs on its own
TClone fork (1). Harnesses reach applications through TMerge's tool server and the model through its gateway,
which record every tool call and model request (2). The publication authority, the only component that changes
the head, receives each finished branch's trace (3), replays it on the head, and publishes the result (4). Use
Back and Next to move between steps.</em></p>

TMerge works with **unmodified harnesses**. To replay a Claude Code branch, it restarts the harness in a
fresh session on the replay fork, and the gateway answers each request that matches the draft's next one
with the recorded reply. The harness fast-forwards through the draft at tool speed, rebuilding its own
history and to-do list, until it reaches the first changed result. Codex CLI writes each tool call's run
time into its requests, so TMerge re-runs Codex's tool calls itself and resumes Codex's saved session at
the first changed result.

## Making Replay Fast

Replaying after every draft finishes already beats serial execution. TMerge goes further by choosing
*when* to replay and *in which order* to publish. The animation follows two branches: A writes a value
*x*, and B reads *x* before A's write is published.

{{< tmerge/replay-timeline >}}
<p align="center"><em>Two branches from serial execution to TMerge (Figure 4 in the paper). Click a step to
replay it. Times are illustrative.</em></p>

- **Replay at publication (b).** B's draft finishes, fails validation, and is replayed on the new head,
  reusing its first two replies and calling the model again only after its read of *x* returns A's value.
- **Early invalidation (c).** TMerge knows what each draft has read, so the moment A publishes a change
  to something B read, it starts B's redo on a fork of the new head, while the stale draft keeps running.
- **Speculative reordering (d).** Finish order decides which branch loses work, but the opposite order
  may lose far less. Publishing B first leaves everything A observed unchanged, so A's replay reuses every
  reply. When the saving is worth two extra forks, TMerge tries both orders and keeps whichever validates
  first.

System mechanisms keep overhead low. A *warm pool* of pre-forked workspaces hides fork latency, and
TMerge replays *in place* on the head under a rollback checkpoint taken lazily, just before the first
write. A single *publication authority* publishes a branch only if it was built on the current head,
and commits non-conflicting drafts that finish together as one group.

TMerge also handles **people and the outside world**, which cannot be replayed. A person's edit commits
like a branch's publication; TMerge replays affected agent branches on a standby copy of the person's
session, so the person never waits and never sees tentative state. External effects, such as an email,
wait in an outbox until their branch publishes, so none is sent twice or for work that is thrown away.

## See It Run

Both clips are real screen recordings of live TMerge runs on TClone, at normal speed; we only added labels
and an event log.
In the first, two Claude Code branches work on one LibreOffice Calc workbook. Branch A adds a Profit
column and publishes first. Branch B's read of the sheet now includes Profit, so TMerge replays B on the
new head: it reuses B's opening model reply and calls the model again only after the changed read.

<video controls muted playsinline preload="metadata" poster="/videos/tmerge/agents-poster.png" style="width:100%;border-radius:6px;">
  <source src="/videos/tmerge/agents.mp4" type="video/mp4">
</video>
<p align="center"><em>Two Claude Code branches in one Calc workbook. The bottom right lists TMerge's events as they
happen.</em></p>

In the second, an agent adds a Total row and a bar chart to a LibreOffice Calc expense sheet. Meanwhile, a
scripted person types a new row, Travel 4,800. The person's edit commits at once, with no wait. The agent's
private draft, five bars and a total of 4,600, is now stale. TMerge replays the agent on a standby copy, and
after one new model call it publishes a six-bar chart with a total of 9,400.

<video controls muted playsinline preload="metadata" poster="/videos/tmerge/person-calc-poster.png" style="width:100%;border-radius:6px;">
  <source src="/videos/tmerge/person-calc.mp4" type="video/mp4">
</video>
<p align="center"><em>A person and an agent in one Calc sheet. The person's typing never stalls, and the
published sheet keeps both changes.</em></p>

## How Well Does It Work?

We evaluate TMerge on 40 task groups from OSWorld, WebArena, WorkBench, AppWorld and TerminalBench,
including four *Teammates* workloads in which assistants share a calendar, CRM and project tracker. We
compare it with serial execution, file merge (like git merge), LLM-based merge, OCC, 2PL and CoAgent,
using two commercial harnesses (Claude Code and Codex CLI) and four models.

![Latency vs. task success](/images/tmerge/summary.png)
<p align="center"><em>Latency relative to serial execution (geometric mean over 40 task groups) against task
success. Top-left is better.</em></p>

TMerge is **32% faster than serial** and succeeds in **98%** of runs, at least as often as serial and more
often than any other concurrent approach. It is **42% faster than OCC**, which reruns stale branches from
scratch. File merge fails in 35% of runs and LLM merge in 14%, because merging final results ignores what
each agent saw along the way. 2PL and CoAgent come close when branches touch shared records briefly, but
on OSWorld and WebArena they are slower than serial. Branches there read shared state early and write it
late, and without application-specific changes, 2PL and CoAgent must lock, notify and undo a whole
application.

![Latency and task success per benchmark](/images/tmerge/e2e.png)
<p align="center"><em>Latency relative to serial (top, log scale) and task success (bottom) per benchmark.
Numbers above TMerge's bars: share of model calls reused.</em></p>

Reuse also keeps cost close to serial: TMerge spends only **9% more** on model calls than serial while
finishing 32% sooner, whereas OCC and CoAgent spend 20% and 47% more and are still slower than serial.

<div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;">
<div style="flex:1 1 340px;max-width:49%;">
<img src="/images/tmerge/scaling.png" alt="Scaling with the number of branches" style="width:100%;" />
<p align="center"><em>Scaling from 2 to 32 branches on WorkBench Calendar.</em></p>
</div>
<div style="flex:1 1 340px;max-width:49%;">
<img src="/images/tmerge/human.png" alt="Time added to a person's editing session" style="width:100%;" />
<p align="center"><em>Time each approach adds to a person's editing session. &times;: stale result.</em></p>
</div>
</div>

**More branches.** With 32 branches each moving its own meeting, nothing conflicts, and TMerge and OCC
both finish **74% faster than serial**. When all 32 move the *same* meeting, TMerge is still **54%
faster**, while OCC becomes 20% slower than serial.

**People and agents together.** While a person edits a Writer document or a Calc sheet that an agent is
working on, pausing the agent until the person has been idle for three seconds still produces stale
results, and a ten-second pause delays the session. TMerge is the only approach that is always correct and
adds no idle wait.

**Where the gains come from.** Reusing model calls cuts latency by 41% to 60% compared with rerunning
stale branches; early invalidation removes another 16% to 20% on Calendar and Teammates, and speculative
reordering makes Calendar another 15% faster.

For the full results, including the scaling study and how each baseline works, see our [paper](https://arxiv.org/abs/2612.14219).

## Our Vision

Agents are moving from one assistant per person to many agents working side by side, with each other and
with us, on the same computer. That calls for what version control gave software teams, but for live
applications instead of text files: everyone works on a private branch, and branches merge into one
correct history. TClone makes branching a live workspace cheap. TMerge makes merging it fast and correct,
because an agent's most expensive part, its thinking, can often be kept even after the world around it
has changed.

Head over to <a href="https://github.com/WukLab/merge4agent" target="_blank"><svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="-2 -2 24 24" style="vertical-align:middle;margin-right:0.2em"><path fill="currentColor" d="M18.88 1.099C18.147.366 17.265 0 16.233 0H3.746C2.714 0 1.832.366 1.099 1.099C.366 1.832 0 2.714 0 3.746v12.487c0 1.032.366 1.914 1.099 2.647c.733.733 1.615 1.099 2.647 1.099H6.66c.19 0 .333-.007.429-.02a.504.504 0 0 0 .286-.169c.095-.1.143-.245.143-.435l-.007-.885c-.004-.564-.006-1.01-.006-1.34l-.3.052c-.19.035-.43.05-.721.046a5.555 5.555 0 0 1-.904-.091a2.026 2.026 0 0 1-.872-.39a1.651 1.651 0 0 1-.572-.8l-.13-.3a3.25 3.25 0 0 0-.41-.663c-.186-.243-.375-.407-.566-.494l-.09-.065a.956.956 0 0 1-.17-.156a.723.723 0 0 1-.117-.182c-.026-.061-.004-.111.065-.15c.07-.04.195-.059.378-.059l.26.04c.173.034.388.138.643.311a2.1 2.1 0 0 1 .631.677c.2.355.44.626.722.813c.282.186.566.28.852.28c.286 0 .533-.022.742-.065a2.59 2.59 0 0 0 .585-.196c.078-.58.29-1.028.637-1.34a8.907 8.907 0 0 1-1.333-.234a5.314 5.314 0 0 1-1.223-.507a3.5 3.5 0 0 1-1.047-.872c-.277-.347-.505-.802-.683-1.365c-.177-.564-.266-1.215-.266-1.952c0-1.049.342-1.942 1.027-2.68c-.32-.788-.29-1.673.091-2.652c.252-.079.625-.02 1.119.175c.494.195.856.362 1.086.5c.23.14.414.257.553.352a9.233 9.233 0 0 1 2.497-.338c.859 0 1.691.113 2.498.338l.494-.312a6.997 6.997 0 0 1 1.197-.572c.46-.174.81-.221 1.054-.143c.39.98.424 1.864.103 2.653c.685.737 1.028 1.63 1.028 2.68c0 .737-.089 1.39-.267 1.957c-.177.568-.407 1.023-.689 1.366a3.65 3.65 0 0 1-1.053.865c-.42.234-.828.403-1.223.507a8.9 8.9 0 0 1-1.333.235c.45.39.676 1.005.676 1.846v3.11c0 .147.021.266.065.357a.36.36 0 0 0 .208.189c.096.034.18.056.254.064c.074.01.18.013.318.013h2.914c1.032 0 1.914-.366 2.647-1.099c.732-.732 1.099-1.615 1.099-2.647V3.746c0-1.032-.367-1.914-1.1-2.647z"/></svg>github.com/WukLab/merge4agent</a> to explore the code.

{{< tmerge/checkout-paper >}}
