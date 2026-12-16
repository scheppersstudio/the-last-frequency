# 14S-F: itch build check (nothing uploaded)

**dist:** 61 MB in 299 files. Assets are 53 MB: textures 18, models 18, audio 11, HDRI 6.6. The bundle is 8.4 MB (main JS 5.5 MB, 2.0 MB gzip).
**Smoke on `vite preview`:** pass.
**Relative paths:** test:smoke (`SMOKE_URL`) against a static server that serves dist only under `/html/123456/`, like html.itch.zone: pass. No request left the prefix and there were no 404s.
**Zip:** `tar -a -cf builds\itch-02.zip -C dist .` with Windows tar gives `builds/itch-02.zip`: 52.5 MB, 318 entries, CRC OK. Extracted and served from the nested path, it passes smoke too.
**Gotcha:** run that command in PowerShell or cmd. In Git Bash, `tar` is GNU tar and writes a TAR named .zip (this happened once and was redone).
**Note:** entries start with `./`. If itch ever complains, use `Compress-Archive -Path dist\* -DestinationPath builds\itch-02.zip`.
**Size ideas (optional):** night.hdr (6.6 MB) could become a 1k HDR or a KTX2/RGBE PNG. The texture JPGs could go to WebP.
