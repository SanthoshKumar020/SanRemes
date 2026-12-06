# The three Windows files

Every GitHub release must attach all three:

1. `SanRemes-<version>-setup.exe`
2. `SanRemes-<version>-setup.exe.blockmap`
3. `latest.yml`

electron-updater needs all three. The v0.1.23 release shipped only the
.exe, so every installed app's in-app updater failed with "Update
failed — the update files are missing or invalid".

CI's package-win.yml uploads all three as the `windows-installer`
artifact — the gap was the manual `gh release create` step attaching
only the exe. Every release must attach all three files, then verify
`latest.yml` downloads from the release URL
(`scripts/verify-release.py <version>` does both checks).
