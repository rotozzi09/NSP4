# Nord Stage 4 Native — C++20 + JUCE 8 (Zero Web / Hardware Direto)

Este diretório contém o projeto **100% nativo em C++20 e JUCE 8**, sem HTML, sem CSS, sem JavaScript e sem WebView/Tauri/Electron.

- **macOS:** roda diretamente sobre **CoreAudio**, **CoreMIDI** e renderização **Metal / CoreGraphics** (binário Universal `arm64` + `x86_64`), gerando aplicativo Standalone (`.app`), **AudioUnit (`.component`)** e **VST3 (`.vst3`)**.
- **Windows 11:** roda diretamente sobre **WASAPI / ASIO** e **Direct2D**, gerando aplicativo Standalone (`.exe`) e **VST3 (`.vst3`)**.

---

## 1. Como compilar no Windows 11

### Pré-requisitos (gratuitos)
1. **Visual Studio 2022** (Community) com a carga de trabalho **"Desenvolvimento para desktop com C++"** (inclui CMake e MSVC).
2. **Git for Windows** instalado (para o CMake baixar o JUCE 8 automaticamente).

### Passos no PowerShell ou Terminal do Windows 11
```powershell
cd native-juce
cmake -B build -G "Visual Studio 17 2022" -A x64
cmake --build build --config Release -j
```

### Onde ficam os arquivos gerados
- Aplicativo Standalone: `native-juce\build\NordStage4Native_artefacts\Release\Standalone\Nord Stage 4 Native.exe`
- Plugin VST3 (para DAWs): `native-juce\build\NordStage4Native_artefacts\Release\VST3\Nord Stage 4 Native.vst3`

> No aplicativo Standalone, clique em **Options → Audio/MIDI Settings...** no menu superior para selecionar sua interface de áudio (WASAPI/ASIO) e teclado MIDI USB.

---

## 2. Como gerar o aplicativo nativo do Mac (`.app` / `.dmg`)

### Opção A — Direto no Mac (Terminal)
1. Instale o **Xcode** (ou Command Line Tools: `xcode-select --install`) e o **CMake** (`brew install cmake`).
2. Rode na pasta `native-juce`:
```bash
cd native-juce
cmake -B build -G Xcode
cmake --build build --config Release -j
```
3. Arquivos gerados (Universal Binary Apple Silicon + Intel):
   - App nativo: `build/NordStage4Native_artefacts/Release/Standalone/Nord Stage 4 Native.app`
   - Plugin AudioUnit (Logic/MainStage): `build/NordStage4Native_artefacts/Release/AU/Nord Stage 4 Native.component`
   - Plugin VST3: `build/NordStage4Native_artefacts/Release/VST3/Nord Stage 4 Native.vst3`

### Opção B — Gerar o `.dmg` do Mac a partir do Windows 11 (via GitHub Actions)
O arquivo `.github/workflows/build-native-juce.yml` já está configurado!
Ao enviar este projeto para um repositório no **GitHub** (mesmo trabalhando 100% no Windows 11), o GitHub compila automaticamente na nuvem tanto o pacote do **Windows 11** quanto o **`.dmg` Universal para Mac**, disponíveis para download na aba **Actions** do repositório.
