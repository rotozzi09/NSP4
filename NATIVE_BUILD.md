# Build Nativo — macOS (CoreAudio / CoreMIDI) e Windows (ASIO / WASAPI)

Este projeto usa este painel React como interface gráfica e o diretório `src-tauri/` conectado diretamente ao motor **`nord-core`** do repositório `ymatrix1/nd-matrix-1` + **`cpal`** (áudio nativo) + **`midir`** (MIDI nativo) + **`rustysynth`** (SoundFonts `.sf2`/`.sf3`).

## Pré-requisitos
- Node.js 20+
- Rust (`rustup`) e Tauri CLI (`npm install -D @tauri-apps/cli`)
- **macOS:** Xcode Command Line Tools (CoreAudio e CoreMIDI já são nativos do sistema)
- **Windows:** Visual Studio Build Tools (C++), WebView2 e SDK ASIO (se compilar com flag `asio` para drivers ASIO dedicados)

## Passo a passo para gerar o executável offline

1. Instale as dependências do frontend:
   ```bash
   npm install
   ```

2. Ajuste os imports em `src-tauri/src/main.rs` conforme a versão exata da tag/branch do seu clone de `ymatrix1/nd-matrix-1` (ou aponte `nord-core = { path = "../nd-matrix-1/crates/nord-core" }` para um clone local ao lado do projeto).

3. Execute em modo desenvolvimento nativo:
   ```bash
   npx tauri dev
   ```

4. Gere o instalador final para tocar ao vivo offline:
   - **macOS:** `npx tauri build` (gera `.app` e `.dmg` com CoreAudio / CoreMIDI)
   - **Windows:** `npx tauri build` (gera `.exe` / `.msi` com ASIO / WASAPI)
