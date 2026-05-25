# Logo Canvas Normalizer

Drop in a logo and export a consistent `1200 x 630` PNG canvas.

The app automatically trims empty logo padding, removes flat colored backgrounds, and chooses a white or black canvas so the logo stays visible.

## Run locally

```powershell
node .\server.mjs
```

Then open:

```text
http://127.0.0.1:8765/index.html
```

You can also open `index.html` directly in a browser, but the local server is the most reliable option.
