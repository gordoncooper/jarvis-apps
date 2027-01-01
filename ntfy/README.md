# ntfy

One place every app can send a notice that reaches your phone: [ntfy](https://ntfy.sh), unchanged from upstream.

- **Reading needs a login.** The logins come from one Secret your env seals.
- **Writing to the topic `home` needs none.** An app sends there with no key to keep, once the env lets it reach ntfy.
- **Nothing here can bill you.** Mail, phone calls and payments are off, and only a key of your own would turn them on.

## Turn it on

`<env>` is your env's name, and the commands run in your instance repository. If this is your env's first hosted app, do steps 1 and 2 of Jarvis's [Add a hosted app](https://github.com/gordoncooper/jarvis/blob/main/docs/add-a-hosted-app.md#turn-it-on-in-an-env) first: it turns app hosting on and starts `values/apps.yaml`.

**1. Make a login.** Pick a name (`me` here) and a password. The Secret holds the password's hash. Print it with your env's core release, in the folder named after it:

```bash
~/.cache/jarvis/core/<tag>-<commit>/.venv/bin/python -c 'import bcrypt, getpass; print(bcrypt.hashpw(getpass.getpass().encode(), bcrypt.gensalt(10)).decode())'
```

or with Docker: `docker run --rm -it binwiederhier/ntfy user hash`.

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
jarvis secrets encrypt --env <env> --folder app-ntfy --name ntfy-credentials <file>
```

**3. List the app** in `envs/<env>/values/apps.yaml`:

```yaml
  ntfy:
    version: v0.1.2
    grants:
      - internet      # only if someone has an iPhone
```

**4. Let an app send notices:** add `provide notify ntfy:http` to that app's own `grants`. Its file has to ask for `notify`. Paperless does, and can tell you when a document is in.

Then `jarvis render --env <env>`, `jarvis validate`, commit and push. The web app is at `https://ntfy.apps.<dns suffix>`: sign in, subscribe to `home`, and send yourself a message.

`internet` is for waking iPhones. Apple takes a push only from the app's own maker, so ntfy asks `ntfy.sh` to send it. That's free, needs no account and covers 250 messages a day. It gets a hash of the topic's address and a message number, never the text. Without the grant an iPhone may show messages hours late, each message logs one `Unable to publish poll request`, and everything else works.

## On a phone

It has to reach the web address and trust your env's certificate authority, `envs/<env>/ca.crt` ([how](https://github.com/gordoncooper/jarvis/blob/main/docs/quickstart.md#7-reach-it)). Use the address exactly as it is above, with no slash at the end.

- **Android:** install the certificate on the phone, which ntfy then trusts. Don't accept it in ntfy's own warning: that trusts one certificate, which your env replaces every few months. In ntfy, add your login under Settings → Manage users, then subscribe to `home` on your server.
- **iPhone:** install the certificate as a profile, and switch it on under Settings → General → About → Certificate Trust Settings. In ntfy, set your server as the default server and add your login, then subscribe to `home`.

**Away from home** a phone can't reach ntfy. An iPhone then shows only "New message". An Android phone gets everything once it's back, if that's within twelve hours.

**When a phone stops getting messages,** check that it opens the web address without a warning and that its password is the current one. On an iPhone, remove the subscription and add it again. On Android, let ntfy run in the background without battery limits.

## Send a notice from an app

An app asks for `needs: [notify]` in its `app.yaml` and reads the address as `${need_notify:=notify.invalid}`:

```bash
curl -H "Title: Laundry" -d "The washer is done" "http://<address>/home"
```

Make the title the app's name, so a phone shows who sent it. Priorities, tags and buttons: [ntfy's publishing guide](https://docs.ntfy.sh/publish/).

## Logins, rules and tokens

All are in the same Secret, which can hold any other [ntfy setting](https://docs.ntfy.sh/config/#config-options) too, but for the ones under `env` in `deploy/ntfy.yaml`. Put every value in single quotes, numbers too. Otherwise Kubernetes refuses the whole Secret, and ntfy goes on with the old one or, the first time, doesn't start.

| Key | Value |
| --- | --- |
| `NTFY_AUTH_USERS` | `<name>:<hash>:<role>`, separated by commas. An `admin` reads and writes every topic; a `user` only what the rules allow |
| `NTFY_AUTH_ACCESS` | `<name>:<topic>:<ro, wo, rw or deny>`, separated by commas; the name `*` is anyone with no login. It replaces this app's own rule, so start it with `*:home:wo`: `'*:home:wo,kid:home:ro'` |
| `NTFY_AUTH_TOKENS` | `<name>:<token>`, separated by commas, for a script that shouldn't hold a password. It can do all that login can. Make one with `docker run --rm binwiederhier/ntfy token generate` |

To change any of it, open the Secret, edit it, and seal it again with `--force`. Sealing replaces all of it, so keep the lines you still want:

```bash
umask 077
SOPS_AGE_KEY_FILE=<age_key_file> "$(mise -C ~/.cache/jarvis/core/<tag>-<commit> which sops)" -d envs/<env>/secrets/app-ntfy/ntfy-credentials.sops.yaml > <file>
```

Push it, and once it's applied, restart ntfy, which reads it only when it starts:

```bash
kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-ntfy rollout restart deployment/ntfy
```

If ntfy can't read what you wrote, it doesn't start and its log says why. What you took out is gone. A changed password has to be entered on each phone. A browser that's signed in stays so as long as it's opened every three days: to end that, give the login another name too, also in its rules and tokens.

## Limits

- **Any device on your network can write to `home`,** through the web address. Its notice can carry a link or a button like any other, and it can replace or delete one whose sequence ID it can guess. It can't read one. For notices that have to be genuine, use another topic: only a login or a token can write to it.
- **A message's body is text, up to 4,096 bytes.** ntfy refuses a longer one, and files. It would keep those under links that open without a login, so they are off.
- **One caller gets 60 requests at once, then one every five seconds,** and `429` after that. Each app counts on its own. All phones and browsers count as one, because they come through the Gateway. If they run into it, raise it in the Secret: `NTFY_VISITOR_REQUEST_LIMIT_BURST: '200'`.
- **Wrong passwords count together too:** thirty, then one a minute. A handful of devices that keep trying an old password use that up, and then ntfy refuses right ones as well, phones already set up included.
- **Messages are kept for twelve hours,** and the volume isn't backed up. If it's lost, so are they, and browsers sign in again. Phones carry on.
