import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { normalizePdfContent } from './pdf-content';
import { pdfBase64 } from './pdf-base64';

function safeFailure(stage: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // El registro técnico no debe mostrar nombres ni rutas de documentos personales.
  return `${stage}: ${message.replace(/(?:file|content):\/\/\S+/gi, '[archivo]').replace(/[A-Za-z]:\\\S+/g, '[archivo]').slice(0, 180)}`;
}

async function readWithFetch(uri: string): Promise<string> {
  const response = await fetch(uri);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blob = await response.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

/** One picker for registration and corrections; cancellation preserves the previous CV. */
export async function pickCvPdf(): Promise<{content:string;name:string} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf', copyToCacheDirectory: true, base64: true, multiple: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) throw new Error('No se seleccionó ningún PDF. Inténtalo nuevamente.');
  try {
    if (asset.size && asset.size > 3 * 1024 * 1024) throw new Error('El CV supera los 3 MB. Comprime el PDF y vuelve a adjuntarlo.');
    let raw: string | undefined;
    if (Platform.OS === 'web') {
      raw = asset.base64;
    } else {
      const failures: string[] = [];
      // El selector puede devolver file:// o content:// según el proveedor de Android.
      // Algunas versiones de Expo Go leen uno de ellos con File y otras con la API legacy.
      try { raw = await new File(asset.uri).base64(); }
      catch (error) { failures.push(safeFailure('File', error)); }
      if (!raw && asset.uri.startsWith('file://')) {
        try {
          raw = await LegacyFileSystem.readAsStringAsync(asset.uri, { encoding: LegacyFileSystem.EncodingType.Base64 });
        } catch (error) { failures.push(safeFailure('Legacy', error)); }
      }
      if (!raw && LegacyFileSystem.cacheDirectory) {
        const cachedUri = `${LegacyFileSystem.cacheDirectory}cv-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`;
        try {
          await LegacyFileSystem.copyAsync({ from: asset.uri, to: cachedUri });
          try { raw = await new File(cachedUri).base64(); }
          catch (error) {
            failures.push(safeFailure('CacheFile', error));
            raw = await LegacyFileSystem.readAsStringAsync(cachedUri, { encoding: LegacyFileSystem.EncodingType.Base64 });
          }
        } catch (error) { failures.push(safeFailure('Copy', error)); }
        finally {
          try { await LegacyFileSystem.deleteAsync(cachedUri, { idempotent: true }); }
          catch { /* La limpieza no debe ocultar el resultado del archivo. */ }
        }
      }
      if (!raw) {
        try { raw = await readWithFetch(asset.uri); }
        catch (error) { failures.push(safeFailure('Fetch', error)); }
      }
      if (!raw) {
        console.warn('CV PDF no legible', { scheme: asset.uri.split(':')[0], size: asset.size, failures });
        throw new Error('No pudimos leer este PDF. Descárgalo en Archivos o Descargas del celular y vuelve a seleccionarlo.');
      }
    }
    return {content:normalizePdfContent(pdfBase64(raw)), name:asset.name};
  } finally {
    // The web picker allocates a blob URL; release it after reading the bytes.
    if (Platform.OS === 'web' && asset.uri.startsWith('blob:')) URL.revokeObjectURL(asset.uri);
  }
}
