---
"cli-sound": patch
---

Look for audio players in the `PATH` directly, instead of starting a shell for each one. On Windows, programs in the current folder are no longer used, and `.bat` and `.cmd` files are skipped instead of failing. The package has no dependencies now.
