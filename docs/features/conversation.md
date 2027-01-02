# Conversation

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.20.0/open-wide.gif" alt="In the Conversation tab, Open wide expands a refund thread over the code and shows its replies and reply box. Back to the code returns the thread to its entry. Both transitions are slowed down in this GIF." width="720">

The **Conversation** tab lists the PR's comments, review summaries and threads, each in its own box. Press a thread's file and line to see it in the code while the list keeps your place. Press **Open wide** on an entry to read it at full width over the diff. There and on the diff, you can ask about a thread, and reply when GitHub allows it. To reply to a resolved thread, open the PR with **Open as local worktree**. **Resolve** is available if the thread is open and you have permission to resolve it. `Esc` goes back to the code where you left it.

## Images and diagrams

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.12.0/diagrams.gif" alt="A comment flowchart about returns switches to its Mermaid source and back." width="720">

Supported Mermaid flowcharts and sequence diagrams render inside GitHub comments. **Show source** opens their code. In the **Conversation** tab, press **Open wide** first to see that button. Diagrams over 4,096 characters or with unsupported statements stay as code. See the [diagram limits](../reference.md#github-pull-requests).

Supported GitHub attachments in PNG, JPEG, GIF and WebP show in place up to 5 MiB and 50 million pixels. Select an image to open it in your browser. One that could not be read leaves a dashed frame, or a small icon in a sentence, with **Try again**. Other attachments and external images appear as links. With reduced motion on, animated attachments appear as links too.

See [conversation, threads and attachments](../reference.md#github-pull-requests).
