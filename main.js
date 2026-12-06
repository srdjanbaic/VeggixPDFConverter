const {
    app,
    BrowserWindow,
    nativeImage,
    ipcMain,
    dialog
} = require('electron');

const path = require('path');
const fs = require('fs/promises');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { pathToFileURL } = require('url');

const execFileAsync = promisify(execFile);

// OCR language models (bundled with the application).
const tessdataPath = app.isPackaged
    ? path.join(process.resourcesPath, 'tessdata')
    : path.join(__dirname, 'assets', 'tessdata');

let mainWindow = null;

const ALLOWED_FORMATS = [
    'txt',
    'docx',
    'odt',
    'rtf',
    'html',
    'md'
];

// --------------------------------------------------
// MAIN WINDOW
// --------------------------------------------------

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        minWidth: 900,
        minHeight: 600,
        title: 'Veggix PDF Converter',
        icon: path.join(__dirname, 'build', 'icons', '512x512.png'),
        backgroundColor: '#f5f6fa',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    const appIcon = nativeImage.createFromPath(
        path.join(__dirname, 'build', 'icons', '512x512.png')
    );

    console.log('Ikonica učitana:', !appIcon.isEmpty());
    console.log('Dimenzije ikonice:', appIcon.getSize());

    mainWindow.setIcon(appIcon);

    mainWindow.loadFile(
        path.join(__dirname, 'src', 'index.html')
    );

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// --------------------------------------------------
// FILE DIALOGS
// --------------------------------------------------

ipcMain.handle('select-pdf-files', async () => {
    const result = await dialog.showOpenDialog(
        mainWindow,
        {
            title: 'Select PDF files',
            properties: [
                'openFile',
                'multiSelections'
            ],
            filters: [
                {
                    name: 'PDF Documents',
                    extensions: ['pdf']
                }
            ]
        }
    );

    if (result.canceled) {
        return [];
    }

    return result.filePaths.map(filePath => ({
        name: path.basename(filePath),
        path: filePath
    }));
});

ipcMain.handle('select-output-folder', async () => {
    const result = await dialog.showOpenDialog(
        mainWindow,
        {
            title: 'Select output folder',
            properties: [
                'openDirectory',
                'createDirectory'
            ]
        }
    );

    if (result.canceled || result.filePaths.length === 0) {
        return null;
    }

    return result.filePaths[0];
});

// --------------------------------------------------
// HTML HELPERS
// --------------------------------------------------

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function createHtmlDocument(text, title) {
    const safeTitle = escapeHtml(title);

    const safeText = escapeHtml(text)
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${safeTitle}</title>
<style>
    body {
        font-family: Arial, sans-serif;
        font-size: 11pt;
        line-height: 1.6;
        margin: 40px;
        color: #222;
    }

    pre {
        font-family: Arial, sans-serif;
        white-space: pre-wrap;
        overflow-wrap: break-word;
    }
</style>
</head>
<body>
<pre>${safeText}</pre>
</body>
</html>`;
}

// --------------------------------------------------
// OCR LANGUAGE SETTINGS
// --------------------------------------------------

function normalizeOcrLanguage(language) {
    const selected = String(language || 'srp_latn+srp+eng')
        .split('+')
        .filter(Boolean);

    // Preserve the three-language combination that gave
    // the best results in our OCR tests.

    if (
        selected.includes('srp_latn') &&
        selected.includes('srp') &&
        selected.includes('eng')
    ) {
        return 'srp_latn+srp+eng';
    }

    // Keep a consistent order for Serbian Cyrillic + English.
    if (
        selected.includes('srp') &&
        selected.includes('eng')
    ) {
        return 'srp+eng';
    }

    return selected.join('+') || 'srp_latn+srp+eng';
}

// --------------------------------------------------
// PDF TEXT EXTRACTION
// --------------------------------------------------

async function extractPdfText(
    pdfPath,
    useOcr,
    language,
    tempDir
) {
    let extractedText = '';

    try {
        const result = await execFileAsync(
            'pdftotext',
            [
                '-layout',
                pdfPath,
                '-'
            ],
            {
                maxBuffer: 50 * 1024 * 1024
            }
        );

        extractedText = result.stdout || '';

    } catch (error) {
        console.error(
            `pdftotext failed for ${pdfPath}:`,
            error.message
        );

        if (!useOcr) {
            throw new Error(
                'Could not extract text from this PDF. Enable OCR and try again.'
            );
        }
    }

    // If the PDF already contains selectable text,
    // use it without OCR.

    if (extractedText.trim().length > 30 && !useOcr) {
        return extractedText;
    }

    if (!useOcr) {
        return extractedText;
    }

    // --------------------------------------------------
    // OCR
    // --------------------------------------------------

    const imagePrefix = path.join(tempDir, 'page');

    await execFileAsync(
        'pdftoppm',
        [
            '-png',
            '-r',
            '300',
            pdfPath,
            imagePrefix
        ],
        {
            maxBuffer: 50 * 1024 * 1024
        }
    );

    const files = await fs.readdir(tempDir);

    const imageFiles = files
        .filter(file => /^page-\d+\.png$/i.test(file))
        .sort((a, b) => {
            const numberA = Number(
                a.match(/page-(\d+)\.png/i)[1]
            );

            const numberB = Number(
                b.match(/page-(\d+)\.png/i)[1]
            );

            return numberA - numberB;
        });

    if (imageFiles.length === 0) {
        throw new Error(
            'OCR could not create page images from this PDF.'
        );
    }

    const pages = [];

    const ocrLanguage = normalizeOcrLanguage(language);

    for (let i = 0; i < imageFiles.length; i++) {
        const imagePath = path.join(
            tempDir,
            imageFiles[i]
        );

        const result = await execFileAsync(
            'tesseract',
            [
                imagePath,
                'stdout',
                '--tessdata-dir',
                tessdataPath,
                '-l',
                ocrLanguage,
                '--psm',
                '3'
            ],
            {
                maxBuffer: 50 * 1024 * 1024
            }
        );

        let pageText = result.stdout || '';

        // Correct OCR page headers using the actual page order.
        pageText = pageText.replace(
            /^[ \t]*(?:Page|Раде)\s+\d+.*$/gim,
            `Page ${i + 1} of ${imageFiles.length}`
        );

        pages.push(pageText);
    }

    return pages.join('\n\n');
}

// --------------------------------------------------
// LIBREOFFICE CONVERSION
// --------------------------------------------------

async function runLibreOffice(
    inputFile,
    outputFolder,
    format,
    profileDir
) {
    const profileUrl = pathToFileURL(profileDir).href;

    const args = [
        `-env:UserInstallation=${profileUrl}`,
        '--headless',
        '--convert-to',
        format,
        '--outdir',
        outputFolder,
        inputFile
    ];

    const result = await execFileAsync(
        'libreoffice',
        args,
        {
            timeout: 120000,
            maxBuffer: 20 * 1024 * 1024
        }
    );

    return result;
}

// --------------------------------------------------
// DOCUMENT CONVERSION
// --------------------------------------------------

async function convertDocument(file, settings) {
    const pdfPath = file.path;

    const originalName = path.parse(
        file.name || path.basename(pdfPath)
    ).name;

    const format = settings.format;

    const outputFolder = settings.outputFolder;

    const tempDir = await fs.mkdtemp(
        path.join(os.tmpdir(), 'veggix-pdf-')
    );

    const profileDir = path.join(
        tempDir,
        'libreoffice-profile'
    );

    const stageFolder = path.join(
        tempDir,
        'stage'
    );

    try {
        await fs.mkdir(stageFolder, {
            recursive: true
        });

        await fs.mkdir(profileDir, {
            recursive: true
        });

        // Extract PDF text.

        const text = await extractPdfText(
            pdfPath,
            settings.ocrEnabled,
            settings.ocrLanguage,
            tempDir
        );

        if (!text || !text.trim()) {
            throw new Error(
                'No text could be extracted from this PDF. Try enabling OCR.'
            );
        }

        const outputFile = path.join(
            outputFolder,
            `${originalName}.${format}`
        );

        // Remove an existing output file.

        await fs.rm(outputFile, {
            force: true
        });

        // --------------------------------------------------
        // TXT
        // --------------------------------------------------

        if (format === 'txt') {
            await fs.writeFile(
                outputFile,
                text,
                'utf8'
            );
        }

        // --------------------------------------------------
        // MARKDOWN
        // --------------------------------------------------

        
else if (format === 'md') {
    let firstHeadingFound = false;
    const seenHeadings = new Set();

    const lines = text.split(/\r?\n/);
    const markdownLines = [];

    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();

        // Preserve paragraph separation.
        if (!trimmed) {
            markdownLines.push('');
            continue;
        }

        const letters = trimmed.match(/\p{L}/gu) || [];
        const uppercaseLetters = trimmed.match(/\p{Lu}/gu) || [];

        const isUppercaseHeading =
            letters.length >= 4 &&
            trimmed.length <= 80 &&
            uppercaseLetters.length / letters.length >= 0.85 &&
            !/^\d/.test(trimmed);

        // Detect conservative title-case headings.
        const previousBlank =
            i === 0 || !lines[i - 1].trim();

        const nextBlank =
            i === lines.length - 1 || !lines[i + 1].trim();

        const words = trimmed.split(/\s+/);

        const isTitleCaseHeading =
            previousBlank &&
            nextBlank &&
            words.length <= 6 &&
            trimmed.length <= 60 &&
            !/[.!?;:]$/.test(trimmed) &&
            !/^(This|Ovo|All|Sve|Numbers|Page|Final|Test)\b/i.test(trimmed) &&
            words.every(word =>
                /^[\p{Lu}][\p{L}\p{N}'’-]*$/u.test(word)
            );

        const isHeading =
            isUppercaseHeading || isTitleCaseHeading;

        if (isHeading) {
            const headingKey = trimmed.toLocaleLowerCase();

            if (seenHeadings.has(headingKey)) {
                continue;
            }

            seenHeadings.add(headingKey);

            if (!firstHeadingFound) {
                firstHeadingFound = true;
                markdownLines.push(`# ${trimmed}`);
            } else {
                markdownLines.push(`## ${trimmed}`);
            }

            continue;
        }

        // Preserve numbered lists.
        if (/^\d+[.)]\s+/.test(trimmed)) {
            markdownLines.push(trimmed);
            continue;
        }

        // Preserve bullet lists.
        if (/^[-*+]\s+/.test(trimmed)) {
            markdownLines.push(trimmed);
            continue;
        }

        markdownLines.push(trimmed);
    }

    const markdown = markdownLines
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim() + '\n';

    await fs.writeFile(
        outputFile,
        markdown,
        'utf8'
    );
}


        else if (format === 'html') {
            const html = createHtmlDocument(
                text,
                originalName
            );

            await fs.writeFile(
                outputFile,
                html,
                'utf8'
            );
        }

        // --------------------------------------------------
        // ODT / DOCX / RTF
        // --------------------------------------------------

        else if (
            format === 'odt' ||
            format === 'docx' ||
            format === 'rtf'
        ) {
            const htmlFile = path.join(
                tempDir,
                `${originalName}.html`
            );

            const html = createHtmlDocument(
                text,
                originalName
            );

            await fs.writeFile(
                htmlFile,
                html,
                'utf8'
            );

            // First convert HTML to ODT.

            await runLibreOffice(
                htmlFile,
                stageFolder,
                'odt',
                profileDir
            );

            const odtFile = path.join(
                stageFolder,
                `${originalName}.odt`
            );

            await fs.access(odtFile);

            if (format === 'odt') {
                await fs.copyFile(
                    odtFile,
                    outputFile
                );

            } else {
                // Then convert ODT to DOCX or RTF.

                await runLibreOffice(
                    odtFile,
                    outputFolder,
                    format,
                    profileDir
                );

                await fs.access(outputFile);
            }
        }

        else {
            throw new Error(
                `Unsupported output format: ${format}`
            );
        }

        // Verify output.

        const stats = await fs.stat(outputFile);

        if (stats.size === 0) {
            throw new Error(
                'The converted file is empty.'
            );
        }

        return {
            success: true,
            input: file.name || path.basename(pdfPath),
            output: outputFile,
            format: format,
            size: stats.size
        };

    } finally {
        // Remove temporary files and profile.

        await fs.rm(tempDir, {
            recursive: true,
            force: true
        }).catch(error => {
            console.error(
                'Could not remove temporary directory:',
                error.message
            );
        });
    }
}

// --------------------------------------------------
// CONVERT DOCUMENTS IPC
// --------------------------------------------------

ipcMain.handle(
    'convert-documents',
    async (event, settings) => {
        const files = settings.files || [];

        const format = settings.format;

        const outputFolder = settings.outputFolder;

        const results = [];
        const errors = [];

        if (!files.length) {
            return {
                success: false,
                results,
                errors: ['No PDF files selected.']
            };
        }

        if (!outputFolder) {
            return {
                success: false,
                results,
                errors: ['Please select an output folder.']
            };
        }

        if (!ALLOWED_FORMATS.includes(format)) {
            return {
                success: false,
                results,
                errors: ['Invalid output format selected.']
            };
        }

        try {
            await fs.access(outputFolder);
        } catch {
            return {
                success: false,
                results,
                errors: ['The selected output folder is not accessible.']
            };
        }

        const total = files.length;

        for (let i = 0; i < total; i++) {
            const file = files[i];

            const fileName = file.name || path.basename(file.path);

            try {
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send(
                        'conversion-progress',
                        {
                            current: i + 1,
                            total,
                            percent: Math.round(
                                (i / total) * 100
                            ),
                            fileName,
                            message: `Converting ${fileName}...`
                        }
                    );
                }

                const result = await convertDocument(
                    file,
                    settings
                );

                results.push(result);

            } catch (error) {
                console.error(
                    `Conversion failed for ${fileName}:`,
                    error
                );

                errors.push(
                    `${fileName}: ${error.message}`
                );
            }

            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(
                    'conversion-progress',
                    {
                        current: i + 1,
                        total,
                        percent: Math.round(
                            ((i + 1) / total) * 100
                        ),
                        fileName,
                        message: `Processed ${fileName}`
                    }
                );
            }
        }

        return {
            success: errors.length === 0,
            results,
            errors
        };
    }
);

// --------------------------------------------------
// APPLICATION LIFECYCLE
// --------------------------------------------------

app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

