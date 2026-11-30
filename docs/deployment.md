# Deployment configuration

The repository runs CI and Docker smoke tests without deployment credentials. A new checkout can start from an empty database using the [local setup guide](local-development.md). Hosting is opt-in.

## GitHub Actions

For a repository with the release infrastructure already provisioned, set these repository variables under **Settings → Secrets and variables → Actions**.

| Variable                 | Value                                                                                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `SITE_DEPLOY_REPOSITORY` | This repository's full name in `owner/repository` form. Keep it unset until the target repository and its environments have been configured. |
| `SITE_PREVIEW_ORIGIN`    | Preview HTTPS origin, for example `https://preview.example.com`.                                                                             |
| `SITE_PRODUCTION_ORIGIN` | Production HTTPS origin, for example `https://www.example.com`. The emergency workflow also uses it as the snapshot source.                  |
| `SITE_PAGES_ORIGIN`      | Separate HTTPS origin where the emergency snapshot will be served, for example `https://emergency.example.com`.                              |

Set the origins without a URL path, query or credentials. Configure the `preview` and `production` environments and their own deployment secrets. Keep production approval required. The workflows expect restricted release gateways and the matching migration and regional publication setup. A GitHub variable does not provision those services.

Open feature PRs against `dev`, verify the actual preview deployment, then use a regular merge from `dev` into `main`. Production candidate selection verifies the completed dev run, exact Git tree, ancestry and both retained artifacts. Production reuses those artifacts and requires the configured environment approval.

## Emergency Pages

Configure GitHub Pages to deploy through Actions and bind its domain in the repository's Pages settings. The production origin must provide the validated public frontend export under `/__emergency/`. The snapshot workflow reads publicly accessible data anonymously and keeps the previous deployment if validation fails. Start with **Static emergency Pages → Run workflow → Validate a fresh snapshot without publishing**.

## Existing local deployments

Retain the Compose project name, PostgreSQL database name, user, password and volume names from the existing installation. The Compose file preserves its legacy values when these settings are absent. Copy the new `.env.example` only for a new installation, or set the variables to the values already in use. For a new site, the example uses the `personal-home` Compose project and a separate `personal_home` database. `SITE_IMAGE` controls the local Compose image name.

`ADMIN_TOTP_ISSUER` controls the issuer label shown for newly enrolled authenticators. The default is `Site Admin`. Existing authenticators keep their enrollment.
