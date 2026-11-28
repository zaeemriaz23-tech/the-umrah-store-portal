
## v3.24.0 additions
- Fleet = your five real types (Car/Sedan 3 pax, Hi-Staria 7, GMC 6, Hiace 10, Bus 45). Hi-Staria and Bus use small images taken from your own site screenshot; replace public/media/photos/fleet-hyundai-staria-*.webp and fleet-bus-*.webp with higher-resolution photos when you have them.
- Website chat assistant (lib/chatbot.js): instant replies from your vehicle, departure and FAQ data; uses OpenRouter AI automatically when a key is configured; stops when a team member replies. Test: scripts/chatbot-test.js.
- No login timeout: sessions last ten years and renew on every request (server.js). Sign-out or suspending a user still ends access.
- docs/DEPLOY-SAFE.md: exact CMD commands to push to GitHub and deploy on Hostinger without data loss.
