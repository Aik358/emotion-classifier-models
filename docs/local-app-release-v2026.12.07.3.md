# Windows local app v2026.12.07.3

Extract the ZIP and run `Initialize-Local.bat`. After choosing **Start the local app**, press **Enter** for **Classic Web App** or enter **2** for **Extension Web App**. Setup is available in English and Simplified Chinese.

- **Classic** opens `/classic/` and uses the original prediction form, six-class results, and benchmark table. It selects M4 by default when the bundled classical models are installed.
- **Extension** opens `/extension/` and includes research charts, an interactive architecture view, and the inference trace. Use **Download and install 94.60% multi-branch extension** in the model menu to enable the extension checkpoint.

Both browser pages share one localhost service. Rerun the launcher to switch versions or open the other route on the same local port. The app ZIP includes the classical models. The pinned Transformer and extension weights are available separately in releases `v2026.11.23` and `v2026.12.07`.

## Download and verification

| Asset | Size | SHA-256 |
|---|---:|---|
| `EmotionClassifier_Local_App_v2026.12.07.3.zip` | 9,729,135 bytes | `264760fe78999f237a9d65472ed3d46bf241aac121d487811f174a687f656d38` |

- The ZIP passed the CRC check and the 12 server and Python probe tests passed.
- On Windows, the extracted BAT installed the bundled classical pack into an empty model directory and started Classic with the default choice. A second launch and switching to Extension both reused the same server process.
- Browser smoke tests ran an M4 prediction in Classic and a prediction with the published 94.60% extension weights in Extension. Extension displayed the three branch scores, geometric pool, fused distribution, and gate decision.
