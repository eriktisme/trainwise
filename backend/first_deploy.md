# The first deploy

This guide takes the backend from nothing to running at `https://api.trainwise.dev`.
You do it once.
After that, a deploy is only step 10: start the Deploy workflow.

Most of the time goes to waiting: for Clerk to see its DNS records, and for Intervals.icu to approve the app.
Why the deploy works this way is in [the README, under Deploying](README.md#deploying).

## Before you start

You need:

- Owner access to the Cloudflare account that holds the `trainwise.dev` zone.
- A Neon account.
- A Grafana Cloud account; see steps 8d and 8e.
- A Better Stack account; see step 8f.
- An Apple Developer Program membership and a RevenueCat account, for the subscription only; see step 8i.
- The Clerk application TrainWise signs in with.
- The TrainWise app registered with Intervals.icu, and approved; see step 5.
- The TrainWise app registered with Hevy, by an account with Hevy Pro; see step 5b.
- Admin access to the GitHub repository, and the GitHub CLI signed in: `gh auth status`.
- 1Password, with the [1Password CLI](https://developer.1password.com/docs/cli/get-started/) signed in: `op signin`, then `op vault list` to check.
- `jq`, which macOS has.

Each step gives you a value, which you keep in a vault named `TrainWise` in 1Password, one item per service, such as `Clerk` or `PostHog`.
`backend/.envrc.example` and `mobile/.envrc.example` read them from there by those names, and step 9 puts them into GitHub from there, so no value waits in a note or lands in your shell's history.
Make the vault once:

```bash
op vault create TrainWise
```

Then define `tw_keep`, in the terminal you work in, which keeps what you pipe into it as one field of an item, and makes the item the first time:

```bash
tw_keep() {
  local value item
  value="$(cat)"
  item="$(op item get "$1" --vault TrainWise --format json 2>/dev/null)" ||
    item="$(jq -n --arg title "$1" '{title: $title, category: "API_CREDENTIAL", fields: []}')"
  item="$(printf '%s' "$item" | jq --arg label "$2" --rawfile value <(printf '%s' "$value") \
    '.fields = [(.fields[] | select(.label != $label)), {id: ($label | gsub(" "; "_")), type: "CONCEALED", label: $label, value: $value}]')"
  if op item get "$1" --vault TrainWise >/dev/null 2>&1; then
    printf '%s' "$item" | op item edit "$1" --vault TrainWise >/dev/null
  else
    printf '%s' "$item" | op item create --vault TrainWise - >/dev/null
  fi
}
```

The value goes in through a pipe, usually from the clipboard with `pbpaste`, and reaches 1Password as JSON on standard input, never as a command-line argument, which [1Password warns](https://developer.1password.com/docs/cli/reference/management-commands/item/) is kept in your shell's history and visible to other processes.
Copying a field again replaces it.

## 1. Cloudflare: the account ID

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com) and pick the account that holds `trainwise.dev`.
2. Press `Cmd + K`, type `Copy account ID`, and pick the result.
   Or open the `trainwise.dev` domain's Overview page, where the API section near the bottom shows the Account ID with a copy button.

[Cloudflare's guide](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/) shows both.

Keep it, with the ID on the clipboard:

```bash
pbpaste | tw_keep Cloudflare 'account id'
```

## 2. Cloudflare: the deploy token

The deploy needs a token that can change the Workers and the `trainwise.dev` zone, and nothing else.

1. Go to My Profile, API Tokens, and choose Create Token.
2. At the bottom, next to Create Custom Token, choose Get started.
3. Name it `trainwise-deploy`.
4. Add these permissions, one row each:

   | Type    | Permission                                            | Access |
   | ------- | ----------------------------------------------------- | ------ |
   | Account | Workers Scripts                                       | Edit   |
   | Account | Hyperdrive                                            | Edit   |
   | Account | Queues                                                | Edit   |
   | Account | Secrets Store                                         | Edit   |
   | Account | AI Gateway                                            | Edit   |
   | Account | Turnstile                                             | Edit   |
   | Account | Workers KV Storage                                    | Edit   |
   | Account | Workers Observability                                 | Edit   |
   | Account | Access: Organizations, Identity Providers, and Groups | Edit   |
   | Account | Access: Apps                                          | Edit   |
   | Account | Access: Policies                                      | Edit   |
   | Account | Zero Trust                                            | Edit   |
   | Account | Account Settings                                      | Read   |
   | Zone    | Workers Routes                                        | Edit   |
   | Zone    | DNS                                                   | Edit   |
   | Zone    | Zone WAF                                              | Edit   |
   | Zone    | Bot Management                                        | Edit   |
   | Zone    | Transform Rules                                       | Edit   |
   | Zone    | Zone                                                  | Read   |

5. Under Account Resources, choose Include and the TrainWise account.
6. Under Zone Resources, choose Include, Specific zone, and `trainwise.dev`.
   Not "All zones": the token should not be able to touch any other site in the account.
7. Leave Client IP Address Filtering empty, because GitHub's runners have no fixed address.
8. Continue to summary, then Create Token, and copy the token.
   Cloudflare shows it only once.

Keep it, with the token on the clipboard:

```bash
pbpaste | tw_keep Cloudflare 'deploy token'
```

Each row is the permission Cloudflare's API reference names for a call the deploy makes: Workers Scripts for the Workers, their Workflow, Cron Triggers and custom domain, Workers Routes for attaching `api.trainwise.dev` (as [Cloudflare's Workers authorization page](https://developers.cloudflare.com/workers/authorization/workers/) asks), Hyperdrive, Queues and Secrets Store for those resources and Alchemy's state store, AI Gateway for the Coach's gateway, Turnstile for the waitlist form's widget, Workers KV Storage for the KV namespace that `Cloudflare.Website.Vinext` makes to cache the site's pages, Workers Observability for the destinations that send the Workers' logs and traces to Grafana, the three Access rows and Zero Trust for the support console's team and login, its Access applications, their policies, and the device check and Gateway rule, Transform Rules for the site's security headers, DNS Edit for Clerk's records, Zone WAF and Bot Management for the edge rules, Zone Read to find the zone, and Account Settings Read to read the account.
Cloudflare makes the DNS record and the certificate for a custom domain itself, so the token needs no SSL permission, and DNS Edit only for Clerk's records.
The first deploy is still what proves the list.
If the deploy fails on a permission, step 10 says what to do.

## 3. Cloudflare: check the zone's security rules

The deploy owns the zone's custom security rules and rate limiting rules, and replaces them with its own on every deploy.

1. In the dashboard, open the `trainwise.dev` zone, then Security, then Security rules (on older dashboards: Security, WAF).
2. Look at Custom rules and Rate limiting rules.

If either list has a rule you want to keep, copy it down now: the deploy will remove it, and it belongs in `alchemy.run.ts` instead.
If both are empty, there is nothing to do.

## 4. Neon: an API key

1. Open the [Neon console](https://console.neon.tech) and switch to the organization the project should live in.
2. Open the organization's Settings, then API keys, and create a new organization API key named `trainwise-deploy`.
   You need to be an admin of the organization.
3. Copy it: Neon shows it only once.

Use an organization key, not a personal one: with a personal key, [Neon's API](https://api-docs.neon.tech/reference/createproject) needs to be told which organization a new project belongs to, and `alchemy.run.ts` does not say.
An organization key belongs to one organization, so the project lands there.

Keep it, with the key on the clipboard:

```bash
pbpaste | tw_keep Neon 'api key'
```

You do not create a project: the deploy creates it, in the EU (Frankfurt), with Postgres 17.

## 5. Intervals.icu: the OAuth app

Athletes connect Intervals.icu through TrainWise's OAuth app, and the deploy will not start without its ID and secret.

1. Sign in to Intervals.icu as the athlete who owns the app, and open [the OAuth app page](https://intervals.icu/oauth/apply).
2. If there is no app yet, apply for one, with this redirect URI:

   ```text
   https://api.trainwise.dev/providers/intervals/return
   ```

3. Wait until it is approved.
   Until then it shows as Pending and has no working ID or secret.
4. Once approved, it shows up on your Intervals.icu settings page, under your apps; Manage App shows the client ID and the client secret, and lets you edit the redirect URIs.

The steps follow the Intervals.icu developer's [OAuth support post](https://forum.intervals.icu/t/intervals-icu-oauth-support/2759).

Keep each, copying it on the Manage App page just before:

```bash
pbpaste | tw_keep Intervals.icu 'client id'
pbpaste | tw_keep Intervals.icu 'client secret'
```

New Activities reach TrainWise through the app's webhooks, so set them up on the same Manage App page:

1. Set the Webhook URL to `https://api.trainwise.dev/providers/intervals/webhook`.
2. Set the webhook secret to a long random value, made and kept in 1Password first, then copied to paste on the page:

   ```bash
   openssl rand -hex 32 | tw_keep Intervals.icu 'webhook secret'
   op read -n 'op://TrainWise/Intervals.icu/webhook secret' | pbcopy
   ```

   Intervals.icu sends it as `secret` in the body of every webhook, and the API refuses any webhook without it.

3. Tick these webhook types: `ACTIVITY_UPLOADED`, `ACTIVITY_UPDATED`, `ACTIVITY_DELETED`, `ACTIVITY_ANALYZED`, `APP_SCOPE_CHANGED`, `SPORT_SETTINGS_UPDATED` and the wellness one, described as "... HRV etc. updated".
   TrainWise takes it to be called `WELLNESS_UPDATED`, which no Intervals.icu document names yet; once one arrives, check the API's logs for its type, and if it is called something else, change `workOf` in `domain/contexts/providers/domain/webhook.ts` to match.
   Without it, a morning's wellness arrives when the phone asks for an Update, or with the next night's run.

TrainWise sends each Athlete's planned Workouts to their Intervals.icu calendar, so it asks for `CALENDAR:WRITE` beside its read scopes when an Athlete connects.
The scope is asked for on each connection, not set on the Manage App page, as the [OAuth support post](https://forum.intervals.icu/t/intervals-icu-oauth-support/2759) describes, so there is nothing to tick.
To see their Workouts on the watch, an Athlete also switches on "Upload planned workouts" in the Garmin part of their own Intervals.icu settings.

## 5b. Hevy: the OAuth app

Athletes connect Hevy through TrainWise's OAuth app, and the deploy will not start without its ID and secret.
Making one needs Hevy Pro; the Athletes who connect need none.

1. Sign in at [developers.hevy.com/apps](https://developers.hevy.com/apps) with the Hevy account that will own the app, and create one.
2. Give it this redirect URI:

   ```text
   https://api.trainwise.dev/providers/hevy/callback
   ```

3. Tick the scopes `read-workout`, `modify-routine` and `read-exercise`: TrainWise reads finished workouts back, keeps its routines in a TrainWise folder, and reads the Athlete's exercise list for the Coach.
   They are fixed once the app is made, and Athletes see them before they connect.
4. Set its webhook URL to `https://api.trainwise.dev/providers/hevy/webhook`.
   Hevy signs each webhook with the client secret, so there is no separate webhook secret.
   If the API does not answer 200 three times running, Hevy removes the URL and emails the owner; add it again once the API is fixed.
5. Until Hevy has reviewed the app, only its owner can connect; apply for review on the same page before offering it to other Athletes.

The steps follow Hevy's [authentication guide](https://developers.hevy.com/authentication).

Keep each, copying it on the app's page just before:

```bash
pbpaste | tw_keep Hevy 'client id'
pbpaste | tw_keep Hevy 'client secret'
```

## 6. Clerk: the production instance

The API only accepts sign-ins signed by the production Clerk instance, so it needs that instance's address and public key.

1. In the [Clerk dashboard](https://dashboard.clerk.com), open the TrainWise application and switch to Production.
   If there is no production instance yet, create one, with `trainwise.dev` as its domain.
2. Clerk lists DNS records to add, under Domains, as [its production guide](https://clerk.com/docs/guides/development/deployment/production) describes.
   You do not add them: the deploy does, from `CLERK_DNS` in `alchemy.run.ts`, with the proxy off, since Clerk checks each record by looking it up and a proxied one answers with Cloudflare's addresses.
   Compare Clerk's list with `CLERK_DNS`; if they differ, as they will for a new Clerk instance, change `CLERK_DNS` in a pull request before step 10.
3. After step 10, press Verify in Clerk, and wait until it shows every record as verified.
   This can take from minutes to a few hours, and steps 4 to 8 need none of it.
4. Open API keys.
   Check the Frontend API URL is `https://clerk.trainwise.dev`, which `CLERK_ISSUER` names in `.envrc.example` and step 9; if it is not, change both.
5. On the same page, choose Show JWT public key, and copy the PEM Public Key, as [Clerk's manual JWT verification guide](https://clerk.com/docs/guides/sessions/manual-jwt-verification) shows.
   It begins `-----BEGIN PUBLIC KEY-----`, and it becomes `CLERK_JWT_KEY`; `tw_keep` keeps its line breaks:

   ```bash
   pbpaste | tw_keep Clerk 'jwt public key'
   ```

6. On the same page, copy the Secret key, which begins `sk_live_`, and keep it.
   The API uses it to delete an Athlete's User when they erase their account, to add an address to the waitlist and to look for one there, and the console API to find a User by email.

   ```bash
   pbpaste | tw_keep Clerk 'secret key'
   ```

   Keep the app's two publishable keys too, as `mobile/.envrc.example` reads them, copying each just before: this page's Publishable key, which a Release build uses, and the development instance's, from its own API keys page, which development builds use.

   ```bash
   pbpaste | tw_keep Clerk 'publishable key'               # production, pk_live_
   pbpaste | tw_keep Clerk 'development publishable key'   # development, pk_test_
   ```

7. Open Webhooks, and choose Add Endpoint, as [Clerk's guide to syncing with webhooks](https://clerk.com/docs/guides/development/webhooks/syncing) describes.
   Set the Endpoint URL to `https://api.trainwise.dev/webhooks/clerk`, subscribe to `user.deleted` and `session.created`, and create it.
   A User deleted in the dashboard, or anywhere else outside the app, is then erased in TrainWise too, as [erasing an account](domain/erasure/README.md#a-user-deleted-at-clerk) describes, and each sign-in goes into [the account's history](domain/contexts/athletes/README.md#account-history).
8. On the endpoint's page, copy the Signing Secret, which begins `whsec_`, and keep it.
   The API refuses any webhook it did not sign.

   ```bash
   pbpaste | tw_keep Clerk 'webhook signing secret'
   ```

9. Before the first TestFlight build for anyone outside the team, switch the instance to [waitlist mode](https://clerk.com/docs/guides/secure/restricting-access#waitlist), so only invited people can sign up.
   At launch, open sign-up to everyone.

## 7. The state passphrase

Alchemy keeps a record of what it deployed, and encrypts the secrets in it, such as the database passwords, with a passphrase.

Make one straight into 1Password, before you go on:

```bash
openssl rand -base64 32 | tw_keep Alchemy 'state passphrase'
```

If it is ever lost, nothing can read the secrets in the record again, and every deploy stops, as [Deploying](README.md#deploying) explains.

## 8. Sentry

Sentry is how TrainWise tells you something broke in the background, where no one is looking.
It is the only alert for a message that failed every try and died, as a `MessageDeadLettered` issue that names the message's type and why it died, described in [When a message keeps failing](README.md#when-a-message-keeps-failing).
It is also the only alert when Intervals.icu stops sending webhooks, as an `IntervalsWebhooksSilent` issue from the nightly catch-up, described in [Noticing silent webhooks](domain/contexts/providers/README.md#noticing-silent-webhooks).
So a deploy fails without it.

Open the Sentry project, then Settings, SDK Setup, Client Keys (DSN), and copy the DSN, as [Sentry's DSN page](https://docs.sentry.io/concepts/key-terms/dsn-explainer/) describes, and keep it.
Keep the app's DSN too, from the project its crashes go to, which may be the same, as `mobile/.envrc.example` reads it:

```bash
pbpaste | tw_keep Sentry 'api dsn'
pbpaste | tw_keep Sentry 'app dsn'
```

Then make sure each new issue reaches you by email:

1. In the project's Alerts, keep or create an issue alert that sends an email to you when a new issue is created and when a resolved issue comes back.
2. In your own account's Notifications, keep email on for Issue Alerts.
3. Once you have fixed what an issue reports, such as webhooks arriving again or a dead message sent again, resolve it, so the next time emails you again rather than adding to an issue already open.

## 8b. Cloudflare: the Coach's gateway token

The Coach reaches Claude through Cloudflare AI Gateway, which the deploy creates with authentication on and logging off.
The API Worker proves itself to the gateway with a token of its own, and never holds the Anthropic key, which step 12 gives the gateway.

1. Go to My Profile, API Tokens, and choose Create Token, then Create Custom Token.
2. Name it `trainwise-coach-gateway`.
3. Add one permission: Account, AI Gateway, Run.
4. Under Account Resources, choose Include and the TrainWise account.
5. Continue to summary, Create Token, and copy the token.

Keep it, with the token on the clipboard:

```bash
pbpaste | tw_keep 'AI Gateway' token
```

### The Coach eval's own Anthropic key

CI runs the real Coach eval on a pull request that changes the Coach, and fails it when a situation scores below its pass mark, as [In CI](domain/contexts/coaching/README.md#in-ci) describes.
It reaches Anthropic directly, not through the gateway, with a key of its own from a workspace with a monthly spend limit.
Never give the eval the gateway's token, and keep the workspace's limit on.

1. In the [Claude Console](https://platform.claude.com), make a workspace named `trainwise-coach-eval`, give it a monthly spend limit, such as 50 dollars, then make an API key in it, and keep it:

   ```bash
   pbpaste | tw_keep Anthropic 'eval key'
   ```

2. From the repository's folder, create the `coach-eval` Environment and set its one secret:

   ```bash
   gh api -X PUT 'repos/{owner}/{repo}/environments/coach-eval' --silent
   op read -n 'op://TrainWise/Anthropic/eval key' | gh secret set ANTHROPIC_API_KEY --env coach-eval
   ```

3. Once the pull request that adds the check has merged, make the `Coach eval` check required on `master`, beside the other checks, and require a pull request to be up to date with `master` before it merges, so the Coach that merges is the one that was scored.
   It also drops any required deployment, which only a paid run would make, and fails, changing nothing, when the ruleset requires no status checks:

   ```bash
   ruleset=$(gh api 'repos/{owner}/{repo}/rulesets' --jq '.[] | select(.name == "default") | .id')
   body=$(gh api "repos/{owner}/{repo}/rulesets/$ruleset" | jq '
     if any(.rules[]; .type == "required_status_checks") then . else error("The default ruleset requires no status checks, so there is nowhere to add Coach eval.") end
     | {name, target, enforcement, conditions, bypass_actors: (.bypass_actors // []),
        rules: [.rules[] | select(.type != "required_deployments")
          | if .type == "required_status_checks" then
              .parameters.strict_required_status_checks_policy = true
              | if any(.parameters.required_status_checks[]; .context == "Coach eval") then .
                else .parameters.required_status_checks += [{context: "Coach eval", integration_id: 15368}] end
            else . end]}') &&
     printf '%s' "$body" | gh api -X PUT "repos/{owner}/{repo}/rulesets/$ruleset" --input - --silent
   ```

   15368 is GitHub Actions, which reports every other required check.

## 8c. PostHog: the project and its personal API key

The app and the jobs Worker send product events to PostHog EU Cloud, and erasing an account deletes the Athlete's PostHog person with their events, as [`backend/README.md`](README.md#posthog) describes.

1. Sign up at `https://eu.posthog.com`, so the data stays in the EU, and create the TrainWise project.
2. In the project's settings, copy the Project API key, which begins `phc_`, the app's `EXPO_PUBLIC_POSTHOG_KEY`, and keep it; then copy the project ID, a number, and keep it:

   ```bash
   pbpaste | tw_keep PostHog 'project key'
   pbpaste | tw_keep PostHog 'project id'
   ```

3. Under your account's Personal API keys, create one named `trainwise-erasure`, scoped to that project alone, with only Person, Write and Feature flag, Write.
   The jobs Worker deletes a person with it, and each deploy makes the app's feature flags with it.
4. Copy it and keep it, as `POSTHOG_PERSONAL_API_KEY`:

   ```bash
   pbpaste | tw_keep PostHog 'personal api key'
   ```

5. Set the Project API key in EAS for the app's builds, as `EXPO_PUBLIC_POSTHOG_KEY`, as [`mobile/README.md`](../mobile/README.md#settings) lists it.
   The jobs Worker sends its events with the same key, as `POSTHOG_PROJECT_KEY`, which step 9 sets.

## 8d. Grafana Cloud: where the logs and traces go

Cloudflare keeps the Workers' logs for only a few days, so the deploy has Cloudflare send them, with their traces, to Grafana Cloud, where the alerts read them, as [Logs and traces in Grafana](README.md#logs-and-traces-in-grafana) describes.
So a deploy fails without it.

1. Sign up at `https://grafana.com`, and create the stack in an EU region, such as `eu-west-2`, so the logs stay in the EU.
   The region cannot be changed later.
2. In the stack, go to Connections, Add new connection, search for `OpenTelemetry`, and choose OpenTelemetry (OTLP).
3. Choose Quickstart, then JavaScript, then Create a new token, name it `trainwise-cloudflare`, and create it.
4. Under Environment variables, the page shows `OTEL_EXPORTER_OTLP_ENDPOINT`, a URL ending in `/otlp`, and the instance ID, a number, next to the token.
   Keep the three, one at a time, with each on the clipboard:

   ```bash
   pbpaste | tw_keep Grafana 'otlp endpoint'
   pbpaste | tw_keep Grafana 'instance id'
   pbpaste | tw_keep Grafana 'otlp token'
   ```

The deploy adds `/v1/logs` and `/v1/traces` to the endpoint, and signs in with the instance ID and the token, as [Cloudflare's Grafana Cloud page](https://developers.cloudflare.com/observability/export/opentelemetry/grafana-cloud/) describes.
Cloudflare checks the endpoint and the token when it creates each destination, so a wrong one fails the deploy rather than losing logs.

## 8e. Grafana Cloud: the service level objectives and their alerts

The deploy also puts the service level objectives in the same stack: their recording and alert rules, an SLO each, a dashboard, the email contact point and the notification policy, as [The objectives in Grafana](README.md#the-objectives-in-grafana) describes.
It calls the stack's API with a service account token, so a deploy fails without it.

1. In the stack, go to Administration, Users and access, Service accounts, and choose Add service account.
   Name it `trainwise-deploy` and give it the Admin role: writing alert rules, contact points and the notification policy through the provisioning API needs Admin, and the folder, the dashboard and the SLOs need at least Editor.
2. Choose Add service account token, name it `trainwise-deploy`, with no expiry date or one you will renew, and copy it.
3. Keep it, then the stack's address, such as `https://trainwise.grafana.net`, then the address the alerts go to, one at a time, with each on the clipboard:

   ```bash
   pbpaste | tw_keep Grafana 'api token'
   pbpaste | tw_keep Grafana 'url'
   pbpaste | tw_keep Grafana 'alert email'
   ```

4. So Claude Code can read the same logs, traces and alerts, give it a service account of its own that can only look.
   Add another service account, name it `trainwise-claude` and give it the Viewer role, then add a token to it named `trainwise-claude`, and copy it.
   A token of its own can be revoked without breaking a deploy, and Viewer keeps it read-only.

   ```bash
   pbpaste | tw_keep Grafana 'mcp token'
   ```

   Then install the server Claude Code runs, `brew install mcp-grafana`, and keep the 1Password CLI signed in.
   The repository's `.mcp.json` starts it through `op run`, which reads `url` and `mcp token` from this entry each time Claude Code starts, so the token is never written to disk.
   Run `/mcp` in Claude Code and check that `grafana` shows as connected.

The deploy reads the logs from the stack's own Loki data source, `grafanacloud-logs`, and writes the counts to its own Prometheus, `grafanacloud-prom`, which every Grafana Cloud stack has under those names; it stops and says so if either is missing.

## 8f. Better Stack: watching TrainWise from outside

Grafana and Sentry only see what the Workers log, so Better Stack checks the API, trainwise.dev and the docs website from outside, listens for the hourly and nightly runs, and shows them on the status page at `status.trainwise.dev`, as [Watching from outside](README.md#watching-from-outside) describes.
The deploy makes all of it with an API token, so a deploy fails without one.

1. Sign up at `https://betterstack.com` with the address the alerts should reach, on the free plan.
   Its emails go to the account's members, and you are the only one.
2. Go to API tokens, Team-based tokens, choose the team, and create a token with Incidents selected, named `trainwise-deploy`.
3. Copy it and keep it:

   ```bash
   pbpaste | tw_keep 'Better Stack' 'api token'
   ```

Only the `prod` stage is watched, so only its deploy needs the token, which step 9 puts in the production Environment as `BETTER_STACK_API_TOKEN`; another stage makes nothing in Better Stack and pings nothing.

The status page asks Better Stack for the subdomain `trainwise`, which must be free across all of Better Stack; if the deploy says it is taken, change `subdomain` in `alchemy.run.ts`.

## 8g. Brevo: the season log's list

Brevo, a newsletter service in the EU, sends the season log to the waitlist addresses that confirmed they want it, and keeps every email's unsubscribe link, as [`backend/README.md`](README.md#brevo) describes.
The API asks Brevo to send its double opt-in email, and Brevo's webhook tells it when someone confirms or leaves, so a deploy fails without the four values below.

1. Sign up at `https://www.brevo.com` on the free plan.
2. Under Senders, Domains, add `marketing.trainwise.dev`, and let Brevo verify it.
   A deploy has already delegated that subdomain to Brevo with two NS records in `alchemy.run.ts`, so Brevo keeps its own email records there; never add them by hand in Cloudflare, since a deploy puts the zone back.
   Marketing email sends from its own subdomain so that its reputation with inbox providers stays apart from `trainwise.dev`, which sends the app's own email, such as sign-in codes.
   Then add the sender `season-log@marketing.trainwise.dev`, named TrainWise.
   Leave Authorized IPs off for API keys: the API runs on Workers, which call out from no fixed address.
3. Under Contacts, Lists, create the list `Season log`, and keep its ID, the number Brevo shows beside it:

   ```bash
   printf '%s' 3 | tw_keep Brevo 'list id'   # with the list's own number for 3
   ```

4. Under Campaigns, Templates, create the double opt-in template: the confirmation email someone gets after ticking the box.
   From the sender above, with the subject `Confirm the TrainWise season log`, a line saying they asked for it on trainwise.dev and that nothing is sent until they confirm, and one button whose link is `{{ doubleoptin }}`, where Brevo puts the confirmation link.
   Set its Tag to `optin`, or Brevo answers 400 when the API asks it to send the email.
   Activate it, and keep its ID:

   ```bash
   printf '%s' 12 | tw_keep Brevo 'doi template id'   # with the template's own number for 12
   ```

5. Under SMTP and API, API keys, create one named `trainwise-api`, with access to contacts only, since the API only ever asks Brevo to send its confirmation email; copy it and keep it:

   ```bash
   pbpaste | tw_keep Brevo 'api key'
   ```

6. Make a long random token for the webhook, and keep it:

   ```bash
   openssl rand -hex 32 | tw_keep Brevo 'webhook secret'
   ```

7. Create the marketing webhook through Brevo's API, so it carries the token as a bearer token.
   It needs a key with access to webhooks, which `trainwise-api` lacks, so it answers 403 with that one: give the key webhook access for this one call and take it away after, or use a temporary key and delete it.

   ```bash
   curl --fail -X POST https://api.brevo.com/v3/webhooks \
     -H "api-key: $(op read -n 'op://TrainWise/Brevo/api key')" \
     -H 'Content-Type: application/json' \
     -d "{\"type\": \"marketing\", \"url\": \"https://api.trainwise.dev/webhooks/brevo\", \"description\": \"TrainWise season log\", \"events\": [\"listAddition\", \"unsubscribed\", \"spam\", \"hardBounce\", \"contactDeleted\"], \"auth\": {\"type\": \"bearer\", \"token\": \"$(op read -n 'op://TrainWise/Brevo/webhook secret')\"}}"
   ```

8. After the deploy, ask for the season log on trainwise.dev with an address you read.
   The confirmation email arrives, and nothing is in `season_log.subscribers` yet; follow its link, which lands on `trainwise.dev/season-log/confirmed`, and the address is there.
   Send a test campaign to the list and click its unsubscribe link: the address leaves the list in Brevo and `season_log.subscribers`.
   If the address never reaches `season_log.subscribers`, Brevo sent no `listAddition` for a confirmed contact; its documentation does not say it does, so this step is the check.

## 8h. The support console: your email and your Mac

The support console at `console.trainwise.dev` opens only for you, on a Mac enrolled in the account's Zero Trust team, as [console/README.md](../console/README.md) explains.
The deploy makes the team's login, the device check, the Access applications and the Gateway rule; it needs only the one email they let in.
It also makes the console's three database logins, one of them only for health data and one only for support email, and a Hyperdrive for each, with passwords it generates, so there is nothing to set for those.

1. Keep the email you sign in to the console with:

   ```bash
   printf '%s' 'you@example.com' | tw_keep Console 'owner email'
   ```

2. After the first deploy with it, enrol the Mac: install the Cloudflare One Client with `brew install --cask cloudflare-warp`, open it, choose to log in with Cloudflare Zero Trust, and enter the team name `eriktisme`.
   Cloudflare emails a one-time PIN to that address; enter it, and the client connects.
3. Check that the name exists only on the enrolled Mac: with the client connected, `dig +short console.trainwise.dev` answers with Cloudflare's addresses; with it disconnected, `dig console.trainwise.dev` answers `NXDOMAIN`.
4. Open `https://console.trainwise.dev`, enter the one-time PIN Access emails, and the console opens.

The device check needs Gateway to filter the Mac's traffic, so under Zero Trust, Team & Resources, Devices, Device profiles, the account's settings keep the Gateway proxy on for TCP and UDP.

## 8i. The App Store and RevenueCat: the subscription

TrainWise is one subscription, paid monthly or yearly, and an Athlete can use everything free for the first 14 days.
Apple sells it, and RevenueCat tells the API who has paid.
A deploy needs only [the API key and the webhook](#revenuecat-the-api-key-and-the-webhook), and so the project they belong to; do the rest any time before the app goes to App Review.

The code will use these names, and a product's or an offering's can never be changed, so copy them exactly:

| What                              | Name                                                                       |
| --------------------------------- | -------------------------------------------------------------------------- |
| The app's bundle ID               | `dev.trainwise.app`                                                        |
| The products in App Store Connect | `trainwise.monthly` and `trainwise.yearly`                                 |
| RevenueCat's entitlement          | `trainwise`                                                                |
| RevenueCat's offerings            | `default`, and `waitlist` for people who joined the waitlist before launch |

Three parts wait for something that is not there yet:

- **The webhook** stays disabled until the API that answers it is deployed.
- **App Review** of the products waits for the first app version that has the subscription screen, since [Apple reviews a first subscription together with an app version](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-in-app-purchase/).
- **The waitlist's code** waits until the app is on the App Store, since [nobody can redeem one before](https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-subscription-offer-codes/); the offer behind it can be made now.

### Apple: the account, the agreement and the lower commission

Do these in order: Apple allows no new app or product until the agreement is accepted, and the lower commission asks for it too.

1. [Enroll in the Apple Developer Program](https://developer.apple.com/programs/enroll/), 99 US dollars a year, if there is no membership yet.
   Decide first whether to enroll as an individual or an organization: the App Store shows an individual's legal name as the seller, and an organization needs a D-U-N-S Number.
   RevenueCat's guide says [a new D-U-N-S Number can take up to two weeks](https://www.revenuecat.com/docs/platform-resources/apple-platform-resources/app-store-connect-setup-guide).
2. In [App Store Connect](https://appstoreconnect.apple.com), open Business, then the Agreements tab, find the Paid Apps row, choose View and Agree to Terms, and accept, as [Apple's guide](https://developer.apple.com/help/app-store-connect/manage-agreements/sign-and-update-agreements/) describes.
   Only the Account Holder can, and it cannot be undone.
3. On the same tab, complete each form under Tax Forms, then add a bank account under Bank Accounts, which Apple processes once the forms are in.
   Every developer fills in a US tax form, also outside the United States.
   Check each form before you submit it: [only Apple can change one afterwards](https://developer.apple.com/help/app-store-connect/manage-tax-information/provide-tax-information/).
4. Under Compliance on the same tab, complete the Digital Services Act requirements.
   Apple shows a trader's address, phone number and email address on the app's page in the EU, so choose ones that may be public.
   For an organization that is the address of its D-U-N-S Number; an individual may give a P.O. Box.
   Have a document ready that proves the address.
5. As soon as the agreement is accepted, [enroll in the App Store Small Business Program](https://developer.apple.com/app-store/small-business-program/), which lowers Apple's commission to 15%.
   It asks for every other developer account you own or control.
   The lower rate starts 15 days after the end of Apple's fiscal month in which it approves you, so do not leave this until launch.
6. Wait until the Paid Apps row says Active, which [testing a purchase in Apple's sandbox needs](https://developer.apple.com/help/app-store-connect/configure-in-app-purchase-settings/overview-for-configuring-in-app-purchases/).
   Before that it says Pending User Info while something is missing, and Processing while Apple reviews it.

### App Store Connect: the app and its two products

1. In [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list), choose Identifiers, the add button, App IDs, then App, and register the explicit App ID `dev.trainwise.app`.
   In-App Purchase is on by default.
2. In App Store Connect, open Apps, choose the add button, then New App: iOS, the name `TrainWise`, the bundle ID above, and the SKU `trainwise`, which only you see.
3. In the app's sidebar, under Monetization, open Subscriptions, and create one subscription group with the reference name `TrainWise`.
   One group means nobody can pay for both products at once, and each person gets one free trial.
4. In the group, create both products.
   A product ID can never be changed, or used again after its product is deleted, so check it before you choose Create.

   | Reference name    | Product ID          | Duration | Euro countries | United States |
   | ----------------- | ------------------- | -------- | -------------- | ------------- |
   | TrainWise monthly | `trainwise.monthly` | 1 month  | EUR 12.99      | USD 13.99     |
   | TrainWise yearly  | `trainwise.yearly`  | 1 year   | EUR 129.99     | USD 139.99    |

5. On each product, set the price under Subscription Prices.
   Start from the United States, then check every euro country in the list before you confirm: Apple works out the other prices from taxes and exchange rates, so set those to the euro price yourself.
   See Additional Prices shows more prices to choose from.
6. On each product, under Availability, choose the countries to sell in.
7. On each product, under Purchase Options, choose Edit and answer No to multiple seats, which [Apple allows by default](https://developer.apple.com/help/app-store-connect/manage-subscriptions/manage-purchase-options-for-auto-renewable-subscriptions): a subscription is for one Athlete.
   Leave the App Store as the only place to buy it.
8. Leave Family Sharing off on both, since each family member would have their own Spend Cap.
   [Apple does not let you turn it off again](https://developer.apple.com/help/app-store-connect/configure-in-app-purchase-settings/turn-on-family-sharing-for-in-app-purchases/).
9. In the group, choose Edit Order, and put both products on the same level, since both unlock everything.
10. Add an English localization to the group and to each product, with the name and description people see when they buy.
    A product's name has at most 30 characters and its description at most 45.
11. Back in Subscriptions, under Billing Grace Period, choose [Set Up Billing Grace Period](https://developer.apple.com/help/app-store-connect/manage-subscriptions/enable-billing-grace-period-for-auto-renewable-subscriptions/): 16 days, Only Paid to Paid Renewals, and Production and Sandbox Environment.
    An Athlete whose card fails keeps everything for those days while Apple tries again, but not when the first payment after the trial fails.

The review screenshot under Review Information shows the subscription screen, so add it once the app has one.

### App Store Connect: the free trial and the waitlist's first year

The trial, on each of the two products, as [Apple's guide to introductory offers](https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-introductory-offers-for-auto-renewable-subscriptions/) describes:

1. Under Subscription Prices, choose View all Subscription Pricing, then Set up Introductory Offer.
2. Choose every country the product is sold in, start today, and set no end date.
3. Choose Free, with a duration of 2 weeks, and confirm.

The waitlist's first year, on `trainwise.yearly` alone, as [Apple's guide to offer codes](https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-subscription-offer-codes/) describes:

1. Under Subscription Prices, choose the add button, then Create Offer Codes, and enter the reference name `waitlist-first-year`.
2. Leave the box that stops the subscription renewing unticked, so the second year renews at the normal price.
3. Under customer eligibility, choose New subscribers, and nothing else.
4. When asked whether people can redeem both the code and the introductory offer, choose Yes, so the 14 free days come before the first year is paid.
   An offer cannot be edited once it exists, so be sure of this answer first.
5. Choose the same countries, then Pay up front, for 1 year, at USD 109.99 in the United States and EUR 99.99 in every euro country, and confirm.

The App Store does not tell an app what a code costs, so the app reads the first year's price from a second offer that nobody can buy, with the same price in every country.
On `trainwise.yearly`, choose the add button, then [Create Promotional Offer](https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-promotional-offers-for-auto-renewable-subscriptions/), with the reference name `Waitlist first year, for its price` and the promotional offer identifier `waitlist_first_year`.
Choose Pay up front, for 1 year, and the same prices as the code's offer.
When one of the two changes, change the other too.

Create the code once the app is live on the App Store and before launch day: Apple accepts a code only from then on, which can take up to an hour.
Make it one custom code with no end date for this offer, which every Athlete from the waitlist shares.
Store it as `WAITLIST_OFFER_CODE`, then deploy, also before launch day, so the API can give it to them alone:

```bash
pbpaste | tw_keep RevenueCat 'waitlist offer code'
op read -n 'op://TrainWise/RevenueCat/waitlist offer code' | gh secret set WAITLIST_OFFER_CODE --env production
```

### RevenueCat: the project, the entitlement and the offerings

RevenueCat is free until it tracks 2,500 US dollars of sales a month, then takes 1%, as [its pricing](https://www.revenuecat.com/pricing) says; webhooks are part of that plan.

1. Sign up at [app.revenuecat.com](https://app.revenuecat.com), and create a project named `TrainWise`.
2. In App Store Connect, open Users and Access, Integrations, then In-App Purchase, and generate a key named `RevenueCat`.
   Download it, which Apple allows only once, and copy the Issuer ID from the same page.
   If the page shows none, [RevenueCat's guide](https://www.revenuecat.com/docs/service-credentials/itunesconnect-app-specific-shared-secret/in-app-purchase-key-configuration) says how to make it appear.
3. In RevenueCat, under Apps, add an App Store app named `TrainWise` with the bundle ID `dev.trainwise.app`.
   Under In-app purchase key configuration, upload the key without renaming the file, paste the Issuer ID, and save.
   Wait for "Valid credentials", then delete the downloaded file: if RevenueCat ever needs it again, make a new key and revoke this one.
4. On the same app's page, copy the Apple Server Notification URL, and in App Store Connect paste it under App Information, App Store Server Notifications, as both the production and the sandbox URL, with Version 2, so RevenueCat hears of a renewal or a refund sooner.
5. Once Apple has approved the Small Business Program, enter the date it starts under Apple Small Business Program on the same app's page.
6. Under Product catalog, Products, add `trainwise.monthly` and `trainwise.yearly` for the App Store app, spelled exactly as above.
7. Under Entitlements, create `trainwise`, and attach both products to it.
8. Under Offerings, create both, and make `default` the default offering.
   Their identifiers cannot be changed later.

   | Offering   | Packages                                                                         |
   | ---------- | -------------------------------------------------------------------------------- |
   | `default`  | `$rc_monthly` with `trainwise.monthly`, and `$rc_annual` with `trainwise.yearly` |
   | `waitlist` | `$rc_annual` with `trainwise.yearly`                                             |

An offering holds products, not discounts, so `waitlist` only tells the app whom to show the first year offer to.
The lower price comes from redeeming a code.

In Project settings, General, under Handling multiple app user IDs, choose [Transfer if there are no active subscriptions](https://www.revenuecat.com/docs/projects/restore-behavior).
An active subscription then stays with the Athlete who bought it, and someone whose subscription ended can subscribe again from a new account.
On the app's page, leave Track new purchases from server-to-server notifications off, as [RevenueCat recommends with that choice](https://www.revenuecat.com/docs/platform-resources/server-notifications/apple-server-notifications).

### RevenueCat: the app's key

Under API keys, copy the public SDK key of the `TrainWise` App Store app, which begins `appl_` and is made to ship inside the app:

```bash
pbpaste | tw_keep RevenueCat 'ios public sdk key'
```

`mobile/.envrc` reads it as `EXPO_PUBLIC_REVENUECAT_IOS_KEY`.
Before the first build on EAS, give the project the same variable, from `mobile/`:

```bash
eas env:create --environment production --name EXPO_PUBLIC_REVENUECAT_IOS_KEY --visibility plaintext --value "$(op read 'op://TrainWise/RevenueCat/ios public sdk key')"
```

The app also needs its own number in the App Store, to open the page where the waitlist's code is redeemed.
In App Store Connect, open the app's App Information and copy the Apple ID, which is digits only and no secret:

```bash
pbpaste | tw_keep RevenueCat 'app store id'
eas env:create --environment production --name EXPO_PUBLIC_APP_STORE_ID --visibility plaintext --value "$(op read 'op://TrainWise/RevenueCat/app store id')"
```

### RevenueCat: the API key and the webhook

1. Under API keys, choose New secret API key, name it `trainwise-api`, and choose version V2, since a key works with one version of [RevenueCat's API](https://www.revenuecat.com/docs/api-v2) only.
   Give it two permissions and no more: `customer_information:customers:read_write` and `customer_information:subscriptions:read`.
   Open Customer information permissions and set them on their own rows, since the menu beside that heading sets every row at once.
   It begins `sk_`; copy it and keep it:

   ```bash
   pbpaste | tw_keep RevenueCat 'secret api key'
   ```

   Every request names the project too, so copy its ID from Project settings, General:

   ```bash
   pbpaste | tw_keep RevenueCat 'project id'
   ```

   A subscription names its product by RevenueCat's own ID, not `trainwise.yearly`, so the API needs both IDs to say whether someone pays monthly or yearly.
   Open each product under Product catalog, Products, and copy the ID that begins `prod`.
   Take them from the App Store app's products, since the Test Store has its own two with other IDs, and check that the two you copied differ:

   ```bash
   pbpaste | tw_keep RevenueCat 'monthly product id'
   pbpaste | tw_keep RevenueCat 'yearly product id'
   ```

2. Under Integrations, Webhooks, choose Add new configuration, name it `trainwise-api`, with the URL `https://api.trainwise.dev/webhooks/revenuecat`, for production and sandbox purchases, all apps, and Recommended events.
   Those leave out only repeats of a trial's start and events about experiments, which say nothing about who has paid.
   Set the Webhook status to Disabled, and save.
3. Open the saved webhook, since the option is not there before, turn on HMAC webhook signing, and copy the signing secret, which RevenueCat shows only once; if it is lost, Rotate secret makes a new one.
   RevenueCat signs every webhook with it, as [its webhook guide](https://www.revenuecat.com/docs/integrations/webhooks#webhook-signature-verification-hmac) describes.

   ```bash
   pbpaste | tw_keep RevenueCat 'webhook signing secret'
   ```

4. Check that the list of webhooks shows it as Disabled.
   Once step 10 has deployed the API, set it to Active and send a test event, which must be answered with a 200.

Step 9 hands all five to the deploy.

## 8j. Support email: Email Routing and Email Sending

An email to `support@trainwise.dev` becomes a ticket in the console once Cloudflare hands it to the `support` Worker, as [the support README](domain/support/README.md) explains.
The deploy makes the Worker, its database login and its Hyperdrive; only you can turn on the domain's email.
A deploy works without these steps; until they are done no email arrives, and the console says that sending is not set up.
Do them after the first deploy, since the rule needs the Worker to exist.

1. In the Cloudflare dashboard, open **Compute**, **Email Service**, **Email Routing**, choose **Onboard Domain** and pick `trainwise.dev`.
   Let it add the records it lists: the domain's MX records, an SPF record and a DKIM record.
   If it says another mail service's MX records are there, stop: adding these would take that service's email over.
2. Under the domain's **Routing rules**, create a custom address `support`, choose **Send to a Worker**, and pick the deploy's `support` Worker.
   Leave the catch-all rule off, so only this address is taken in.
3. Wait for the records, usually 5 to 15 minutes and at most a day, then send an email from an address of your own to `support@trainwise.dev`.
   It then shows under **Tickets** in the console.

Then let the console send, which Cloudflare allows to any address only on the Workers Paid plan:

1. In **Compute**, **Email Service**, **Email Sending**, choose **Onboard Domain** and pick `trainwise.dev`.
   Do this after a deploy, which makes the domain's `_dmarc` record; Cloudflare keeps one that exists, and would otherwise add a stricter one.
2. Check the records it lists before you accept them.
   They are all new names, so no record of Clerk, Brevo or the site changes:

   | Type | Name                     | What it is for                                     |
   | ---- | ------------------------ | -------------------------------------------------- |
   | MX   | `cf-bounce`, three times | Where an email that could not be delivered returns |
   | TXT  | `cf-bounce`              | SPF: Cloudflare may send for it                    |
   | TXT  | `cf-bounce._domainkey`   | DKIM: the key each email is signed with            |

   Clerk sends sign-in codes through `clkmail`, `clk._domainkey` and `clk2._domainkey`, and Brevo keeps its own records under `marketing`.
   If the list would change any of those, or `_dmarc`, stop.

3. Before the first reply, select the domain there, open **Settings** and turn off **Enable email preview**.
   Cloudflare turns it on for a new domain and then keeps every email sent for about seven days, also after its Athlete is erased, and [the privacy page](../docs/getting-started/privacy.mdx) says TrainWise turns it off.
4. Wait until the domain shows as ready, usually 5 to 15 minutes and at most a day.
5. In the console, open the ticket your own email made in the steps above and reply to it.
   It says **Sent**, and the reply arrives in the same thread; answer it, and your answer joins the ticket.

## 9. GitHub: fill in the production Environment

The `production` Environment already exists, and only `master` may deploy to it.
Everything below goes into it, so only the Deploy workflow can read it.

From the repository's folder, run these, which read each value from 1Password and hand it to GitHub on standard input.
A secret is never shown again once set; a variable stays readable in the settings.

```bash
op read -n 'op://TrainWise/Cloudflare/deploy token' | gh secret set CLOUDFLARE_API_TOKEN --env production
op read -n 'op://TrainWise/Neon/api key' | gh secret set NEON_API_KEY --env production
op read -n 'op://TrainWise/Alchemy/state passphrase' | gh secret set ALCHEMY_STATE_PASSPHRASE --env production
op read -n 'op://TrainWise/Intervals.icu/client secret' | gh secret set INTERVALS_CLIENT_SECRET --env production
op read -n 'op://TrainWise/Intervals.icu/webhook secret' | gh secret set INTERVALS_WEBHOOK_SECRET --env production
op read -n 'op://TrainWise/Hevy/client secret' | gh secret set HEVY_CLIENT_SECRET --env production
op read -n 'op://TrainWise/Clerk/secret key' | gh secret set CLERK_SECRET_KEY --env production
op read -n 'op://TrainWise/Clerk/webhook signing secret' | gh secret set CLERK_WEBHOOK_SIGNING_SECRET --env production
op read -n 'op://TrainWise/AI Gateway/token' | gh secret set AI_GATEWAY_TOKEN --env production
op read -n 'op://TrainWise/PostHog/personal api key' | gh secret set POSTHOG_PERSONAL_API_KEY --env production
op read -n 'op://TrainWise/Grafana/otlp token' | gh secret set GRAFANA_OTLP_TOKEN --env production
op read -n 'op://TrainWise/Grafana/api token' | gh secret set GRAFANA_API_TOKEN --env production
op read -n 'op://TrainWise/Grafana/alert email' | gh secret set GRAFANA_ALERT_EMAIL --env production
op read -n 'op://TrainWise/Better Stack/api token' | gh secret set BETTER_STACK_API_TOKEN --env production
op read -n 'op://TrainWise/Console/owner email' | gh secret set CONSOLE_OWNER_EMAIL --env production
op read -n 'op://TrainWise/Brevo/api key' | gh secret set BREVO_API_KEY --env production
op read -n 'op://TrainWise/Brevo/webhook secret' | gh secret set BREVO_WEBHOOK_SECRET --env production
op read -n 'op://TrainWise/RevenueCat/secret api key' | gh secret set REVENUECAT_API_KEY --env production
op read -n 'op://TrainWise/RevenueCat/webhook signing secret' | gh secret set REVENUECAT_WEBHOOK_SECRET --env production

op read -n 'op://TrainWise/Cloudflare/account id' | gh variable set CLOUDFLARE_ACCOUNT_ID --env production
gh variable set CLOUDFLARE_SECRETS_STORE_ID --env production   # after step 12, from Secrets Store in the dashboard
gh variable set CLERK_ISSUER --env production --body https://clerk.trainwise.dev
op read -n 'op://TrainWise/Intervals.icu/client id' | gh variable set INTERVALS_CLIENT_ID --env production
op read -n 'op://TrainWise/Hevy/client id' | gh variable set HEVY_CLIENT_ID --env production
op read -n 'op://TrainWise/Clerk/jwt public key' | gh variable set CLERK_JWT_KEY --env production
op read -n 'op://TrainWise/Sentry/api dsn' | gh variable set SENTRY_DSN --env production
op read -n 'op://TrainWise/PostHog/project id' | gh variable set POSTHOG_PROJECT_ID --env production
op read -n 'op://TrainWise/PostHog/project key' | gh variable set POSTHOG_PROJECT_KEY --env production
op read -n 'op://TrainWise/Grafana/otlp endpoint' | gh variable set GRAFANA_OTLP_ENDPOINT --env production
op read -n 'op://TrainWise/Grafana/instance id' | gh variable set GRAFANA_INSTANCE_ID --env production
op read -n 'op://TrainWise/Grafana/url' | gh variable set GRAFANA_URL --env production
op read -n 'op://TrainWise/Brevo/list id' | gh variable set BREVO_LIST_ID --env production
op read -n 'op://TrainWise/Brevo/doi template id' | gh variable set BREVO_DOI_TEMPLATE_ID --env production
op read -n 'op://TrainWise/RevenueCat/project id' | gh variable set REVENUECAT_PROJECT_ID --env production
op read -n 'op://TrainWise/RevenueCat/monthly product id' | gh variable set REVENUECAT_MONTHLY_PRODUCT_ID --env production
op read -n 'op://TrainWise/RevenueCat/yearly product id' | gh variable set REVENUECAT_YEARLY_PRODUCT_ID --env production
```

With no value on the command line, [`gh secret set`](https://cli.github.com/manual/gh_secret_set) and [`gh variable set`](https://cli.github.com/manual/gh_variable_set) read it from standard input, so no value is an argument, and the JWT key keeps its line breaks.
Then check that all of them are there:

```bash
gh secret list --env production     # 19 secrets, or 20 with the waitlist's code
gh variable list --env production   # 16 variables, or 17 after step 12
```

Nothing is left to delete: every value stays only in 1Password and GitHub.

## 10. Deploy

Start the workflow from `master`, and follow it:

```bash
gh workflow run deploy.yml --ref master
gh run watch
```

Or, on GitHub: Actions, Deploy, Run workflow, branch `master`, Run workflow.

The first run takes longer than later ones, because it creates everything: the Neon project and its tables, the Workers, the queues, the custom domain and its certificate, and the edge rules.

If it fails:

- **A Cloudflare permission error**, such as "Authentication error" or "not authorized" on one resource: edit the `trainwise-deploy` token, add the permission the error names, and run the workflow again.
  When the error names none, as Cloudflare's "Unauthorized: Authentication error" while Alchemy computes the plan does not, find the resource added since the last deploy that worked and check that every Cloudflare resource it makes, the ones Alchemy makes for it included, has its row above.
  Alchemy keeps a record of what it already made, so the new run should only make what is still missing.
- **`OwnedBySomeoneElse` on `database` (Neon.Project)**: a run failed after Neon made the project but before Alchemy recorded it, and Alchemy will not take over a project it only knows by name.
  In the Neon console, check it is the only TrainWise project and holds no data you need, delete it, and run again; the new run makes it afresh.
- **A missing value**, such as `CLERK_JWT_KEY`: step 9's list is short one; add it and run again.
- **Anything else**: read the failing step's log, and the [README's Deploying section](README.md#deploying).

## 11. Check it works

```bash
curl -i https://api.trainwise.dev/health          # 200: the API and its database answer
curl -i https://api.trainwise.dev/.env            # 403 from Cloudflare: unserved paths are blocked
curl -i -A "" https://api.trainwise.dev/health    # 403: a request with no user agent is blocked
```

Then:

1. Open the run's Deploy step log and skim it for anything secret: a token, the passphrase, or a `postgres://` address with a password in it.
   GitHub hides the values you set in step 9, but not the ones the deploy makes itself.
2. Sign in on the app against production, and connect Intervals.icu, to see the OAuth return work end to end.
3. In Cloudflare, `trainwise.dev`, Security rules: the API's custom rules and its one rate limiting rule are now there.
4. In Grafana, Explore, a few minutes after the `curl` above: Tempo shows the API's trace of `GET /health`, and after the next hour's Cron Trigger the jobs Worker's trace of it, with Loki holding its log lines, such as `stalled imports failed`. Neither holds a person's data beyond the user agent and city a trace's first span carries.
   In Cloudflare, Observability, Destinations, both destinations say when they last sent.
5. In Grafana, Dashboards, the TrainWise objectives folder holds the dashboard, and Observability, SLO, lists the five objectives.
   Once the app has been used for a few minutes, the dashboard shows events; in Explore, the `trainwise_slo_` metrics are in `grafanacloud-prom`.
   Under Alerting, Alert rules, every `fast burn` and `slow burn` rule is paused, for the four weeks of shadow, and the notification policy sends to `TrainWise owner`.
   If the dashboard stays empty while Loki holds `request answered` lines, check in Explore that `{service_name=~".+"} | json` reads their fields, since the queries in `deploy/objectives.ts` rely on it.
6. In Better Stack, the three monitors are up, and after the next hour's Cron Trigger and the next 03:30 UTC run, both heartbeats are up too.
   Open `https://status.trainwise.dev`: once Better Stack has issued its certificate, the page shows the API, Sync and the nightly run, all green.

## 12. Cloudflare: the Anthropic key on the gateway

Until the gateway holds an Anthropic key, every message to the Coach ends `failed`.
The key lives only on the gateway, as a Provider Key in Secrets Store, as [Cloudflare's Bring Your Own Keys guide](https://developers.cloudflare.com/ai-gateway/configuration/bring-your-own-keys/) describes.

1. In the [Claude Console](https://platform.claude.com), make an API key named `trainwise-coach` in the workspace TrainWise bills to, and copy it.
2. Give that workspace a monthly spend limit in the Claude Console.
   The Spend Cap holds one athlete's month, not everybody's together, so this limit is what caps the total; past it, every message to the Coach ends `failed` until the next month or a higher limit.
   Keep it apart from the workspace of the eval's key, so a run of the eval never uses up what athletes need.
3. In Cloudflare, open AI, AI Gateway, and the `trainwise-coach` gateway the deploy made.
   The account may hold other projects' gateways; a key added to one of those leaves the Coach without one.
4. Under Provider Keys, add a key for Anthropic, paste it, and save it as the default.
5. Under the gateway's Settings, turn off Unified Billing for third-party providers, so a missing key fails plainly rather than billing Cloudflare's own credits.
   Turn off Multi-provider routing there too, so a Claude request can only go to Anthropic, never to another company that serves Claude.
6. Check that Logs stay off and Authentication stays on.

Then check the Coach with one real Conversation, as [Checking the Coach after a deploy](README.md#checking-the-coach-after-a-deploy) describes.
If every message ends `failed`, production's logs say why: `PaymentRequiredError 402` with `payment_defaulted` from the gateway means it holds no key of its own.

If all of that holds, write down anything this guide got wrong, and fix it in the same change as the README.
