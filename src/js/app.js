
const browseButton = document.getElementById('browse-files');
const fileList = document.getElementById('file-list');
const fileCounter = document.getElementById('file-counter');
const dropZone = document.getElementById('drop-zone');
const footerStatus = document.getElementById('footer-status');

const formatCards = document.querySelectorAll('.format-card');
const ocrCheckbox = document.getElementById('ocr-enabled');
const ocrToggle = document.querySelector('.toggle');
const ocrLanguage = document.getElementById('ocr-language');

const browseFolderButton = document.getElementById('browse-folder');
const outputPathElement = document.getElementById('output-path');

const convertButton = document.getElementById('convert-button');
const progressSection = document.getElementById('progress-section');
const progressMessage = document.getElementById('progress-message');
const progressPercent = document.getElementById('progress-percent');
const progressBar = document.getElementById('progress-bar');

let selectedFiles = [];
let selectedFormat = 'txt';
let selectedOutputFolder = null;
let isConverting = false;


// ==========================================
// FILE SIZE
// ==========================================

function formatFileSize(bytes) {
    if (bytes < 1024) {
        return `${bytes} B`;
    }

    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}


// ==========================================
// STATUS
// ==========================================

function updateStatus(message) {
    footerStatus.textContent = message;
}


// ==========================================
// PDF VALIDATION
// ==========================================

function isPdfFile(filePath) {
    return typeof filePath === 'string' &&
        filePath.toLowerCase().endsWith('.pdf');
}


// ==========================================
// ADD FILES
// ==========================================

function addFiles(files) {
    let added = 0;
    let skipped = 0;

    for (const file of files) {
        if (!file || !isPdfFile(file.path)) {
            skipped++;
            continue;
        }

        const alreadyAdded = selectedFiles.some(
            existing => existing.path === file.path
        );

        if (alreadyAdded) {
            skipped++;
            continue;
        }

        selectedFiles.push({
            path: file.path,
            name: file.name,
            size: file.size
        });

        added++;
    }

    renderFileList();

    if (added > 0 && skipped > 0) {
        updateStatus(`${added} file(s) added, ${skipped} skipped`);
    } else if (added > 0) {
        updateStatus(`${added} PDF file(s) added successfully`);
    } else if (skipped > 0) {
        updateStatus('No new PDF files added');
    }

    return added;
}


// ==========================================
// RENDER FILE LIST
// ==========================================

function renderFileList() {
    fileList.replaceChildren();

    fileCounter.textContent =
        `${selectedFiles.length} FILES`;

    if (selectedFiles.length === 0) {
        const message = document.createElement('p');

        message.textContent = 'No documents added yet';

        fileList.appendChild(message);

        return;
    }

    selectedFiles.forEach((file, index) => {
        const item = document.createElement('div');
        item.className = 'file-item';

        const info = document.createElement('div');
        info.className = 'file-info';

        const name = document.createElement('strong');
        name.textContent = file.name;

        const size = document.createElement('span');
        size.textContent = formatFileSize(file.size);

        const removeButton = document.createElement('button');
        removeButton.className = 'remove-file';
        removeButton.textContent = '×';
        removeButton.title = 'Remove file';
        removeButton.type = 'button';
        removeButton.disabled = isConverting;

        removeButton.addEventListener('click', () => {
            selectedFiles.splice(index, 1);
            renderFileList();
            updateStatus('Document removed');
        });

        info.append(name, size);
        item.append(info, removeButton);
        fileList.appendChild(item);
    });
}


// ==========================================
// BROWSE PDF FILES
// ==========================================

browseButton.addEventListener('click', async () => {
    if (isConverting) return;

    try {
        const files = await window.veggix.selectPdfFiles();

        if (files.length > 0) {
            addFiles(files);
        }

    } catch (error) {
        console.error('PDF selection error:', error);
        updateStatus('Unable to select PDF files');
    }
});


// ==========================================
// DRAG & DROP
// ==========================================

['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    document.addEventListener(eventName, event => {
        event.preventDefault();
    });
});

dropZone.addEventListener('dragenter', () => {
    if (isConverting) return;

    dropZone.classList.add('drag-over');
    updateStatus('Drop PDF files to add them');
});

dropZone.addEventListener('dragover', event => {
    event.preventDefault();

    if (isConverting) return;

    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy';
    }

    dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', event => {
    if (!dropZone.contains(event.relatedTarget)) {
        dropZone.classList.remove('drag-over');
    }
});

dropZone.addEventListener('drop', async event => {
    dropZone.classList.remove('drag-over');

    if (isConverting) return;

    const droppedFiles = Array.from(
        event.dataTransfer.files
    );

    const pdfFiles = [];

    for (const file of droppedFiles) {
        try {
            const filePath = window.veggix.getPathForFile(file);

            if (!isPdfFile(filePath)) continue;

            pdfFiles.push({
                path: filePath,
                name: file.name,
                size: file.size
            });

        } catch (error) {
            console.error('Unable to read dropped file:', error);
        }
    }

    if (pdfFiles.length > 0) {
        addFiles(pdfFiles);
    } else {
        updateStatus('No valid PDF documents found');
    }
});


// ==========================================
// OUTPUT FORMAT
// ==========================================

formatCards.forEach(card => {
    card.addEventListener('click', () => {
        if (isConverting) return;

        formatCards.forEach(item => {
            item.classList.remove('active');
        });

        card.classList.add('active');

        selectedFormat = card.dataset.format;

        updateStatus(
            `Output format selected: ${selectedFormat.toUpperCase()}`
        );
    });
});


// ==========================================
// OCR SETTINGS
// ==========================================

function updateOcrState() {
    const enabled = ocrCheckbox.checked;

    ocrToggle.classList.toggle('active', enabled);
    ocrLanguage.disabled = !enabled;

    if (!isConverting) {
        updateStatus(enabled ? 'OCR enabled' : 'OCR disabled');
    }
}

ocrCheckbox.addEventListener('change', () => {
    if (isConverting) {
        ocrCheckbox.checked = !ocrCheckbox.checked;
        return;
    }

    updateOcrState();
});

ocrLanguage.addEventListener('change', () => {
    if (!isConverting) {
        updateStatus(
            `OCR language: ${ocrLanguage.options[ocrLanguage.selectedIndex].text}`
        );
    }
});


// ==========================================
// OUTPUT FOLDER
// ==========================================

browseFolderButton.addEventListener('click', async () => {
    if (isConverting) return;

    try {
        const folder = await window.veggix.selectOutputFolder();

        if (!folder) return;

        selectedOutputFolder = folder;

        outputPathElement.textContent = folder;
        outputPathElement.title = folder;

        updateStatus('Output folder selected successfully');

    } catch (error) {
        console.error('Output folder selection error:', error);
        updateStatus('Unable to select output folder');
    }
});


// ==========================================
// CONVERSION PROGRESS
// ==========================================

window.veggix.onConversionProgress(progress => {
    progressSection.hidden = false;

    progressMessage.textContent = progress.message;
    progressPercent.textContent = `${progress.percent}%`;

    progressBar.style.width = `${progress.percent}%`;
});


// ==========================================
// CONVERSION BUTTON STATE
// ==========================================

function setConversionState(active) {
    isConverting = active;

    convertButton.disabled = active;

    convertButton.innerHTML = active
        ? 'Converting...'
        : 'Convert Documents <span>→</span>';

    browseButton.disabled = active;
    browseFolderButton.disabled = active;

    formatCards.forEach(card => {
        card.disabled = active;
    });

    ocrCheckbox.disabled = active;
    ocrLanguage.disabled = active || !ocrCheckbox.checked;

    renderFileList();
}


// ==========================================
// START CONVERSION
// ==========================================

convertButton.addEventListener('click', async () => {

    if (isConverting) return;

    if (selectedFiles.length === 0) {
        updateStatus('Please add at least one PDF document');
        return;
    }

    if (!selectedOutputFolder) {
        updateStatus('Please select an output folder');
        return;
    }

    progressSection.hidden = false;

    progressMessage.textContent = 'Preparing conversion...';
    progressPercent.textContent = '0%';
    progressBar.style.width = '0%';

    setConversionState(true);

    updateStatus('Conversion started');

    try {
        const result = await window.veggix.convertDocuments({

            files: selectedFiles,

            format: selectedFormat,

            outputFolder: selectedOutputFolder,

            ocrEnabled: ocrCheckbox.checked,

            ocrLanguage: ocrLanguage.value

        });

        progressBar.style.width = '100%';
        progressPercent.textContent = '100%';

        if (result.results.length > 0) {
            progressMessage.textContent =
                `${result.results.length} document(s) converted`;

            updateStatus(
                `${result.results.length} document(s) saved successfully`
            );
        }

        if (result.errors.length > 0) {
            const details = result.errors
                .map(error => `${error.file}: ${error.message}`)
                .join('\n');

            console.error('Conversion errors:', details);

            progressMessage.textContent =
                `${result.errors.length} document(s) failed`;

            updateStatus(
                `Conversion completed with ${result.errors.length} error(s)`
            );

            alert(
                `Some documents could not be converted:\n\n${details}`
            );
        }

        if (result.results.length > 0) {
            alert(
                `Conversion completed!\n\n${result.results.length} document(s) saved to:\n${selectedOutputFolder}`
            );
        }

    } catch (error) {
        console.error('Conversion error:', error);

        progressMessage.textContent = 'Conversion failed';

        updateStatus('Conversion failed');

        alert(`Conversion error:\n\n${error.message}`);

    } finally {
        setConversionState(false);
    }

});


// ==========================================
// INITIAL STATE
// ==========================================

updateOcrState();

renderFileList();

progressSection.hidden = true;

updateStatus('Ready to convert');

console.log('Veggix PDF Converter initialized');




