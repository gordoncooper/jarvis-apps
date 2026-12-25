# ntfy

One place every app can send a notice that reaches your phone: [ntfy](https://ntfy.sh), upstream's image as it is, non-root and with a read-only root filesystem. It asks for no risky grant.

- **Reading needs a login.** The logins come from one Secret your env seals.
- **Writing to the topic `home` needs none.** An app sends there with no key to keep, once the env lets it reach ntfy.
- **Nothing here can bill you.** Mail, phone calls and payments are off, and only a key of your own would turn them on.

## Turn it on

`<env>` is your env's name, and the commands run in your instance repository.

**1. Make a login.** Pick a name (`me` here) and a password. The Secret holds the password's hash, which the first of these prints; the second does the same with Docker.

```bash
~/.cache/jarvis/core/<tag>-<commit>/.venv/bin/python -c 'import bcrypt, getpass; print(bcrypt.hashpw(getpass.getpass().encode(), bcrypt.gensalt(10)).decode())'
docker run --rm -it binwiederhier/ntfy:v2.39.0 user hash
```

**2. Seal the Secret.** ntfy's pod waits until it's there. Write it outside the repository with mode `0600`, keep the single quotes, seal it, then delete it:

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: ntfy-credentials
  namespace: app-ntfy
stringData:
  NTFY_AUTH_USERS: 'me:<hash>:admin'
```

```bash
jarvis encrypt --env <env> --folder app-ntfy --name ntfy-credentials <file>
```

**3. List the app** in `envs/<env>/values/apps.yaml`, and give each app that sends notices its `notify`:

```yaml
apps:
  ntfy:
    version: v0.1.0
    grants:
      - internet                     # only if someone has an iPhone
  myapp:
    grants:
      - provide notify ntfy:http
```

Then `jarvis render --env <env>`, commit and push. The web app is at `https://ntfy.apps.<dns suffix>`: sign in, subscribe to `home`, and send yourself a message.

| Grant | What it's for | Without it |
| --- | --- | --- |
| `internet` | Waking iPhones. Apple delivers a push only from the app's own maker, so ntfy asks `ntfy.sh` to send one. It's free and needs no account, and it gets a hash of the topic's address and a message number, never the text | Android and the browser work as ever. An iPhone shows messages when you open the app, and each message logs one `Unable to publish poll request` |
| `provide notify ntfy:http`, under another app | Lets that app send notices | That app can't reach ntfy |

## On a phone

The phone has to reach the web address and trust your env's certificate authority, `envs/<env>/ca.crt`. In the ntfy app, use the address exactly as it is above, with no slash at the end.

- **Android:** install the certificate on the phone, which ntfy then trusts. In ntfy, add your login under Settings → Manage users, then subscribe to `home` on your server.
- **iPhone:** install the certificate as a profile, and switch it on under Settings → General → About → Certificate Trust Settings. In ntfy, set your server as the default server and add your login, then subscribe to `home`. When the phone can't reach your network, the push says only "New message".

## Send a notice from an app

An app asks for `needs: [notify]` in its `app.yaml` and reads the address as `${need_notify:=notify.invalid}`:

```bash
curl -H "Title: Laundry" -d "The washer is done" "http://<address>/home"
```

Titles, priorities, tags and buttons: [ntfy's publishing guide](https://docs.ntfy.sh/publish/).

## More logins and topics

All in the same Secret. ntfy reads it when it starts, and a login, rule or token you took out is then gone. So seal it again (`--force`), push, and once Flux has applied it, restart the pod:

```bash
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-ntfy delete pod -l app=ntfy
```

| Key | Value |
| --- | --- |
| `NTFY_AUTH_USERS` | `<name>:<hash>:<role>`, separated by commas. An `admin` reads and writes every topic; a `user` only what the rules allow |
| `NTFY_AUTH_ACCESS` | `<name>:<topic>:<ro, wo, rw or deny>`, separated by commas; the name `*` is anyone with no login. It replaces this app's own rule, so start it with `*:home:wo`: `'*:home:wo,kid:home:ro'` |
| `NTFY_AUTH_TOKENS` | `<name>:<token>`, separated by commas, for a script that shouldn't hold a password. `ntfy token generate` prints a token |

Any other [ntfy setting](https://docs.ntfy.sh/config/#config-options) can go there too, but not one that `deploy/ntfy.yaml` sets.

## Limits

- **Any device on your network can write to `home`,** through the web address. ntfy can't tell it from an app. It can't read anything.
- **A message is text, up to 4,096 bytes.** ntfy refuses a longer one, and pictures and files. It would keep those under links that open without a login, so they are off.
- **One caller gets 60 requests at once, then one every five seconds,** and `429` after that. Each app counts on its own. All phones and browsers count as one, because k3s's load balancer hides their addresses. If they run into it, raise `NTFY_VISITOR_REQUEST_LIMIT_BURST`.
- **Messages are kept for twelve hours,** and the volume isn't backed up. If it's lost, so are those messages, and browsers sign in and subscribe again. Phones carry on, and the logins come back from the Secret.

## Upgrading

Move the image in `deploy/ntfy.yaml`, version and digest together, read [ntfy's release notes](https://docs.ntfy.sh/releases/), and bump `VERSION`. ntfy moves its databases to the new version itself. An older ntfy may refuse them: then `kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-ntfy delete deployment/ntfy pvc/data`, and Flux makes both again within ten minutes, empty.
