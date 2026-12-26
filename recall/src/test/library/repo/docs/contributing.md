# Contributing

Thank you. Bug reports with a log are worth more than patches without one.

## Setting up

```sh
cd server && npm ci && npm test
cd ../agent && pip install -e '.[dev]' && pytest
```

No hardware is needed. `--fake` gives you a tide. `--fake-chaos` gives you a tide on a bad connection: it drops one request in five, sends some twice and sets the clock wrong on Thursdays.

## Style

- TypeScript: `npm run format` decides. We don't discuss it.
- Python: `ruff` decides.
- Names in the database and in JSON are `snake_case`, in TypeScript `camelCase`. The border is `server/src/http/router.ts` and nothing crosses it in the wrong clothes.
- A new setting needs a default that is right for a Pi in a shed, a line in the reference, and a reason.
- Error messages say what to do next.

## Commits

One change each. The first line says what the change does for somebody who uses the program.

## Releases

The first Sunday of the month if there is something to release. Whoever does it writes the changelog by hand.

## Behaviour

Be the person that you would like to find on the other end at eleven at night with a broken gauge.
