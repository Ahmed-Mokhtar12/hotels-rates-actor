# Phase 0 probe (private, never published)
Runs on Apify DC IPs. Plain HTTP for detect/google; plain headless Chromium (no stealth plugins) only for `discover` (log BE XHR endpoints).
Runs (est. total ≤ $1.0, cap $1.5):
1. detect: seeds/homepages.txt (155) → engine share. ~$0.10
2. discover: 2 BE URLs per detected engine (≤30) → price endpoints. ~$0.30
3. replay (code after step 2) for ≥6 hotels/engine × 3 dates + child case. ~$0.30
4. google: 15 hotels. ~$0.05
Stop rule: abort any run whose usage passes $0.50; stop all at $1.5.
