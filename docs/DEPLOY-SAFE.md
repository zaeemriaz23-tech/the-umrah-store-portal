# Push to GitHub and deploy on Hostinger - no data loss

Your records live in MySQL (see HOSTINGER.md). A push replaces CODE only. Never delete or overwrite your database, your DATA_DIR folder or your Hostinger environment variables.

## 0. Before pushing (2 minutes)
1. hPanel > Backups: confirm a recent backup exists. Also phpMyAdmin > your database > Export (Quick, SQL) and keep the file.
2. Do NOT change any Hostinger environment variable. Do NOT set RESET_ADMIN.

## 1. Push from Windows (CMD)
First time only, clone the repo:

    cd C:\Users\YOU\Documents
    git clone https://github.com/zaeemriaz23-tech/the-umrah-store-portal.git

Every update (copies the new code over the repo WITHOUT touching node_modules, .git, data or .env):

    cd C:\Users\YOU\Documents\the-umrah-store-portal
    git checkout main
    git pull origin main
    rmdir /s /q %TEMP%\tus-new 2>nul
    mkdir %TEMP%\tus-new
    tar -xf "C:\Users\YOU\Downloads\THE-UMRAH-STORE-PORTAL-FINAL.zip" -C %TEMP%\tus-new
    robocopy "%TEMP%\tus-new\the-umrah-store-portal-main" "." /E /XD node_modules .git data /XF .env
    git add -A
    git status
    git commit -m "v3.24.0: mono redesign, real photos, agent dashboard, chat assistant, no login timeout"
    git push origin main

robocopy prints exit codes 0-7 for success; that is normal. If your default branch is not main, run `git branch --show-current` and use that name in the last command. If git asks you to sign in, use your GitHub username and a Personal Access Token as the password.

## 2. What Hostinger does
Hostinger rebuilds from main. On start the app takes a pre-migration restore point (the version changed to 3.24.0), loads your data from MySQL and restores any missing uploads. Nothing is wiped. If auto-deploy is not connected: hPanel > Node.js app > Redeploy (build: npm ci --omit=dev, start: npm start, entry server.js).

## 3. Check right after the deploy (1 minute)
1. Open https://portal.theumrahstore.com/healthz - it must show "driver":"mysql" and "healthy":true.
2. Sign in as admin with your existing password. Settings > Data & activity > Data safety & backups: status green, counts as expected.
3. Hard-refresh (Ctrl+F5) so browsers load the new CSS/JS.
4. Open the website chat and ask "what vehicles do you have?" - the assistant replies instantly.

## 4. If anything looks wrong
Do not delete anything. In hPanel redeploy the previous commit (or `git revert HEAD` then `git push origin main`). Your data is untouched; `node scripts/restore-backup.js list` shows restore points.

## Notes
- Chat assistant: works with no key. For smarter AI answers add an OpenRouter key under Settings > AI assistant; it is used automatically. A team reply in a chat stops the assistant for that chat.
- Sign-in sessions no longer expire. Use sign-out (or suspend a user) to end a session.
