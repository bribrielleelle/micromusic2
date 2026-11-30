---
name: Dependency security overrides
description: Why esbuild needs an override despite using current stable dependencies.
---

Retain the patched esbuild override until Drizzle's stable dependency chain stops pulling in the vulnerable legacy loader dependency.

**Why:** Updating Drizzle alone could not remove the advisory because its latest stable release still depended on the legacy loader. Using the app's existing patched esbuild avoided a database-tool downgrade or prerelease migration.

**How to apply:** When revisiting this override, inspect the current upstream dependency chain first and verify migration generation without applying database changes.
