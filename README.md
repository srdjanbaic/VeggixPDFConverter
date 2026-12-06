# Veggix PDF Converter

A modern PDF converter for Linux with OCR support for Serbian Latin, Serbian Cyrillic, and English.

## Features

- Convert PDF to TXT, DOCX, ODT, RTF, HTML, and Markdown
- OCR for Serbian Latin, Serbian Cyrillic, and English
- Multi-page PDF processing
- Drag and drop PDF files
- Progress reporting
- Custom output directory

## Requirements

- Debian-based Linux (64-bit)
- Tesseract OCR
- Poppler utilities
- LibreOffice Writer

## Installation

1. Open the [Releases](https://github.com/srdjanbaic/VeggixPDFConverter/releases) page.
2. Download the latest `.deb` package.
3. Open a terminal in the download directory.
4. Install the application:

```bash
sudo apt install "./Veggix PDF Converter-1.0.0-amd64.deb"
```
## Usage

1. Launch Veggix PDF Converter.
2. Select a PDF file or drag and drop it into the application.
3. Choose an output format.
4. Enable OCR if the PDF contains scanned pages.
5. Select the OCR language.
6. Choose the output directory.
7. Start conversion.

## OCR Languages

- Serbian Latin (`srp_latn`)
- Serbian Cyrillic (`srp`)
- English (`eng`)

## Technology

- Electron
- JavaScript
- HTML5 and CSS3
- Poppler
- Tesseract OCR
- LibreOffice

## Project Information

- Version: 1.0.0
- Platform: Linux (Debian-based, amd64)
- Developer: Veggix

## License

MIT License. See [LICENSE](LICENSE).
