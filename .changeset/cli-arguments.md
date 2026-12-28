---
"cli-sound": major
---

In the `cli-sound` command, wrong arguments are explained instead of failing with a stack trace. More than one file, an unknown option, a negative volume or one that is not a number are now errors. For a file name that starts with `-`, write `./` before it.
