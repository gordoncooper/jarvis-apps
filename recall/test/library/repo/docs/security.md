# Security

## What we assume

That the network it is on is mostly friendly, and that some day it will not be. That the server's disk is yours. That agents are in places where somebody could walk off with them.

## If an agent is stolen

Delete it on the **Agents** page. Its token stops working at once. It could only send readings under its own name and read its own channels, so there is nothing else to change. Look at the last day of readings for nonsense and mark it `suspect`.

## Putting it on the internet

Do not, if a tunnel will do. If you must:

- TLS in front, always. The server does not speak it itself, on purpose
- `auth.public_dashboard` only if you are happy for burglars to know when the shed is warm
- `server.trust_proxy: true`, or the limits on wrong passwords will apply to the proxy as a whole
- keep `/metrics` away from the public side

After five wrong passwords from one address the sixth has to wait 30 seconds, and the wait doubles each time up to an hour.

## Passwords and tokens

The password is hashed with scrypt. Tokens are 32 random bytes, shown once, and stored as SHA-256. We can't tell you what a token was. Make another.

To change every agent's token in one go, for instance after somebody with admin rights has left, use `scripts/rotate_tokens.sh`. The old ones work for a further 24 hours.

## Reporting something

Write to security@tidepool.example.org. We answer within three days, and usually on the same evening. Please do not open a public issue first.
