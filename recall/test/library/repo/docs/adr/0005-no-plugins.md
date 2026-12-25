# ADR 5: no plugins on the server

Date: 2025-08-30. Status: accepted.

Asked for every few months. A plugin system is a promise never to change anything on the inside. We would sooner have a small inside and be free to change it.

Agents may be extended, because a sensor is something with one method. For anything else there is the API, the stream and the webhook. If they can't do what you need, tell us what it is, and we'll think about whether they should.

We looked at this again in January 2026 after a long and friendly thread, and left it as it was.
