// A fake player that prints the arguments it receives.
process.stdout.write(JSON.stringify(process.argv.slice(2)));
