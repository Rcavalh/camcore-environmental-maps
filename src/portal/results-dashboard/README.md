# C12 results dashboard

The interface supports the official C2-Tipo-Hou M1 total, genetic, adjusted DBH3
and BLUP views. Species and hybrids show the species-by-environment BLUP.
Genetic sources can display the combined or within-species BLUP. The default
red–yellow–green palette persists across model changes. The BLUP scale is
centred at zero.

The interface scripts depend on a private C12 snapshot containing the dashboard
HTML, frozen predictions, covariance-derived uncertainty, experimental-support
metadata and spatial assets. Deploy the matching snapshot as a unit.

Run the Node entry point src/portal/protected_results.mjs behind an HTTPS reverse
proxy. Set the private snapshot directory in CAMCORE_RESULTS_DIR and the salted
verifier in CAMCORE_RESULTS_PASSWORD_HASH on the protected host. The local
preview mode is intended for loopback testing. When HTTPS access is available,
add the service URL to web/results.html.

GitHub Pages publishes the collection entry from web/. Keep the snapshot and
authentication material on the protected host.
