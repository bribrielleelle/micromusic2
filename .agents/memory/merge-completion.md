---
name: Merge completion
description: Pending merge resolutions may reappear between conversation turns in this workspace.
---

Do not report a merge as complete based only on staging the resolved file.

**Why:** During a pending merge, resolutions repeatedly disappeared between turns and the merge state sometimes cleared without incorporating the incoming branch. The cause was not established.

**How to apply:** Once the user authorizes completing a merge, resolve and finish it in the same work session. Verify the incoming branch is an ancestor of HEAD, no unmerged entries remain, and no merge is pending. Preserve the user's Motion branding and no-Zustand requirement.
