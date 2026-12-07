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
- The Clerk application TrainWise signs in with.
- The TrainWise app registered with Intervals.icu, and approved; see step 5.
- Admin access to the GitHub repository, and the GitHub CLI signed in: `gh auth status`.
- A password manager, for the one value nobody can recover: the state passphrase.

Keep a scratch note open while you work.
Each step gives you a value, and step 9 puts them all into GitHub.
Delete the note at the end.

## 1. Cloudflare: the account ID

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com) and pick the account that holds `trainwise.dev`.
2. Copy the Account ID from the account's home page, in the right-hand column, or from the address bar: it is the long hex string after `dash.cloudflare.com/`.

Note it as `CLOUDFLARE_ACCOUNT_ID`.

## 2. Cloudflare: the deploy token

The deploy needs a token that can change the Workers and the `trainwise.dev` zone, and nothing else.

1. Go to My Profile, API Tokens, and choose Create Token.
2. At the bottom, next to Create Custom Token, choose Get started.
3. Name it `trainwise-deploy`.
4. Add these permissions, one row each:

   | Type    | Permission           | Access |
   | ------- | -------------------- | ------ |
   | Account | Workers Scripts      | Edit   |
   | Account | Hyperdrive           | Edit   |
   | Account | Queues               | Edit   |
   | Account | Secrets Store        | Edit   |
   | Account | Account Settings     | Read   |
   | Zone    | Workers Routes       | Edit   |
   | Zone    | DNS                  | Edit   |
   | Zone    | SSL and Certificates | Edit   |
   | Zone    | Zone WAF             | Edit   |
   | Zone    | Bot Management       | Edit   |
   | Zone    | Zone                 | Read   |

5. Under Account Resources, choose Include and the TrainWise account.
6. Under Zone Resources, choose Include, Specific zone, and `trainwise.dev`.
   Not "All zones": the token should not be able to touch any other site in the account.
7. Leave Client IP Address Filtering empty, because GitHub's runners have no fixed address.
8. Continue to summary, then Create Token, and copy the token.
   Cloudflare shows it only once.

Note it as `CLOUDFLARE_API_TOKEN`.

The permission list is worked out from what `alchemy.run.ts` creates, and the first deploy is what proves it.
If the deploy fails on a permission, step 10 says what to do.

## 3. Cloudflare: check the zone's security rules

The deploy owns the zone's custom security rules and rate limiting rules, and replaces them with its own on every deploy.

1. In the dashboard, open the `trainwise.dev` zone, then Security, then Security rules (on older dashboards: Security, WAF).
2. Look at Custom rules and Rate limiting rules.

If either list has a rule you want to keep, copy it down now: the deploy will remove it, and it belongs in `alchemy.run.ts` instead.
If both are empty, there is nothing to do.

## 4. Neon: an API key

1. Open the [Neon console](https://console.neon.tech), then Account settings, then API keys.
2. Create a new personal API key named `trainwise-deploy`, and copy it.
   Neon shows it only once.

Note it as `NEON_API_KEY`.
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
4. Once approved, its management page shows the client ID and the client secret.

Note them as `INTERVALS_CLIENT_ID` and `INTERVALS_CLIENT_SECRET`.

## 6. Clerk: the production instance

The API only accepts sign-ins signed by the production Clerk instance, so it needs that instance's address and public key.

1. In the [Clerk dashboard](https://dashboard.clerk.com), open the TrainWise application and switch to Production.
   If there is no production instance yet, create one, with `trainwise.dev` as its domain.
2. Clerk lists DNS records to add, under Domains.
   Add each one in Cloudflare, in the `trainwise.dev` zone's DNS records, with the proxy turned off (DNS only, the grey cloud), as Clerk asks.
3. Wait until Clerk shows every record as verified.
   This can take from minutes to a few hours.
4. Open API keys.
   Copy the Frontend API URL, which for production should be `https://clerk.trainwise.dev`, and note it as `CLERK_ISSUER`.
5. On the same page, choose Show JWT public key, pick PEM, and save it to a file, `clerk-jwt.pem`, outside the repository.
   It begins `-----BEGIN PUBLIC KEY-----`, and it becomes `CLERK_JWT_KEY`.

## 7. The state passphrase

Alchemy keeps a record of what it deployed, and encrypts the secrets in it, such as the database passwords, with a passphrase.

1. Make one:

   ```bash
   openssl rand -base64 32
   ```

2. Save it in your password manager, as "TrainWise Alchemy state passphrase", before you go on.

Note it as `ALCHEMY_STATE_PASSPHRASE`.
If it is ever lost, nothing can read the secrets in the record again, and every deploy after that has to make them anew.

## 8. Sentry, optional

To see the Workers' errors in Sentry, open the Sentry project's settings, Client Keys (DSN), and copy the DSN.
Note it as `SENTRY_DSN`.
Without it, the Workers report errors nowhere but their own logs.

## 9. GitHub: fill in the production Environment

The `production` Environment already exists, and only `master` may deploy to it.
Everything below goes into it, so only the Deploy workflow can read it.

From the repository's folder, run each command and paste the value when it asks.
A secret is never shown again once set; a variable stays readable in the settings.

```bash
gh secret set CLOUDFLARE_API_TOKEN --env production
gh secret set NEON_API_KEY --env production
gh secret set ALCHEMY_STATE_PASSPHRASE --env production
gh secret set INTERVALS_CLIENT_SECRET --env production

gh variable set CLOUDFLARE_ACCOUNT_ID --env production
gh variable set CLERK_ISSUER --env production
gh variable set INTERVALS_CLIENT_ID --env production
gh variable set CLERK_JWT_KEY --env production < /path/to/clerk-jwt.pem
gh variable set SENTRY_DSN --env production   # only if you did step 8
```

The JWT key comes from its file, so its line breaks survive.
Then check that all of them are there:

```bash
gh secret list --env production     # 4 secrets
gh variable list --env production   # 4 variables, or 5 with Sentry
```

Delete `clerk-jwt.pem` and your scratch note.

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
  Alchemy keeps a record of what it already made, so the new run should only make what is still missing.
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

If all of that holds, write down anything this guide got wrong, and fix it in the same change as the README.
