import { Platform, Share } from 'react-native';

/** Entrega o backup: no navegador baixa um arquivo; no celular abre o menu de compartilhar (Arquivos, e-mail, WhatsApp...). */
export async function deliverBackup(filename: string, data: unknown): Promise<void> {
  const json = JSON.stringify(data, null, 2);
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
    return;
  }
  await Share.share({ message: json, title: filename });
}

/** Entrega uma planilha CSV: no navegador baixa o arquivo; no iPhone grava o arquivo e abre o menu de compartilhar (Arquivos, Numbers, e-mail...). */
export async function deliverCsv(filename: string, csv: string): Promise<void> {
  const text = '\uFEFF' + csv; // BOM: o Excel reconhece os acentos
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
    return;
  }
  if (Platform.OS === 'ios') {
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const file = new File(Paths.cache, filename);
    file.create({ overwrite: true });
    await file.write(text);
    await Share.share({ url: file.uri });
    return;
  }
  await Share.share({ message: csv, title: filename }); // Android: por enquanto compartilha como texto
}
