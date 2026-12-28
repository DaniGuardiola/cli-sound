---
"cli-sound": major
---

In the `cli-sound` command, options can go before or after the file, and wrong ones are explained instead of failing with a stack trace. More than one file, an unknown option or a volume that is not a number are now errors. For a file name that starts with `-`, write `./` before it.
