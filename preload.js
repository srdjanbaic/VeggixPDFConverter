
const {
    contextBridge,
    ipcRenderer,
    webUtils
} = require('electron');

contextBridge.exposeInMainWorld('veggix', {

    appName: 'Veggix PDF Converter',

    version: '1.0.0',

    selectPdfFiles: () => {
        return ipcRenderer.invoke('select-pdf-files');
    },

    selectOutputFolder: () => {
        return ipcRenderer.invoke('select-output-folder');
    },

    getPathForFile: (file) => {
        return webUtils.getPathForFile(file);
    },

    convertDocuments: (settings) => {
        return ipcRenderer.invoke('convert-documents', settings);
    },

    onConversionProgress: (callback) => {
        const listener = (_event, progress) => {
            callback(progress);
        };

        ipcRenderer.on('conversion-progress', listener);

        return () => {
            ipcRenderer.removeListener(
                'conversion-progress',
                listener
            );
        };
    }

});



