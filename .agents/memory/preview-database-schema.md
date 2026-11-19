---
name: Preview database schema
description: Distinguishing schema drift from a database connection failure in Motion.
---

When auth or admin requests fail despite a healthy preview, compare the actual development database schema with the checked-in schema before changing the connection configuration.

**Why:** The preview database was reachable but lagged behind the app schema. The password reset needed account profile fields in the response to its write, so it failed even though the password field itself existed.

**How to apply:** Check the fields used in both the write and its response, and verify the relevant operation with a temporary account in a rolled-back transaction. Keep existing accounts and credentials untouched.
