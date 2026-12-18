# C12 results dashboard

The second collection on GitHub Pages opens the compact encrypted dashboard.
It supports the complete C12 heatmap, trial-point map, CSV downloads and
C2-Tipo-Hou M1 total, genetic, adjusted DBH3 and BLUP views. The default
red–yellow–green palette persists across model changes. Continuous regional
and global example surfaces are included for E. dunnii, E. grandis and
E. urophylla.

The browser derives a key using PBKDF2-HMAC-SHA256 and decrypts with AES-256-GCM.
Decoded assets and the key remain in memory during the session. GitHub holds
encrypted assets and public key-derivation parameters. A downloadable encrypted
payload permits offline passphrase guessing. Use a strong passphrase when rotating
the package or adding confidential results.

To rebuild, run src/portal/package_results_vault.py with Python and cryptography.
Pass the verified private snapshot path, a new output directory, and
--template web/trial-network. The tool prompts for the password. Verify the
package before promoting the output to web/trial-network. Never stage the
original snapshot, a local test package or the passphrase.

A separate local or HTTPS host can run the complete snapshot with
src/portal/protected_results.mjs. Configure CAMCORE_RESULTS_DIR and the salted
verifier CAMCORE_RESULTS_PASSWORD_HASH on that host. Use preview mode for
loopback testing.
