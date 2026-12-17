export interface UploadedApkResult {
  apkFileName: string;
  storedFileName: string;
  apkUrl: string;
  fileSizeMb: number;
  sha256: string;
}

const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB chunks stay well under Cloud Run 32 MB limit

export async function uploadApkWithProgress(
  file: File,
  idToken: string,
  onProgress?: (percent: number) => void
): Promise<UploadedApkResult> {
  const uploadId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE_BYTES));

  onProgress?.(2);

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * CHUNK_SIZE_BYTES;
    const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
    const slice = file.slice(start, end);

    const formData = new FormData();
    formData.append('uploadId', uploadId);
    formData.append('chunkIndex', String(chunkIndex));
    formData.append('totalChunks', String(totalChunks));
    formData.append('originalName', file.name);
    formData.append('chunk', slice, file.name);

    const resp = await fetch('/api/admin/upload-apk-chunk', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
      body: formData,
    });

    let data: Record<string, unknown> = {};
    try {
      data = (await resp.json()) as Record<string, unknown>;
    } catch {
      throw new Error(
        resp.status === 413
          ? 'Fichier trop volumineux pour une seule requête.'
          : 'Réponse invalide du serveur lors du téléversement APK.'
      );
    }

    if (!resp.ok) {
      throw new Error(
        typeof data.error === 'string'
          ? data.error
          : 'Échec du téléversement du fichier APK.'
      );
    }

    const percent = Math.round(((chunkIndex + 1) / totalChunks) * 100);
    onProgress?.(percent);

    if (chunkIndex === totalChunks - 1) {
      if (typeof data.apkUrl !== 'string') {
        throw new Error('Réponse finale de téléversement incomplète.');
      }
      return {
        apkFileName: String(data.apkFileName ?? file.name),
        storedFileName: String(data.storedFileName ?? ''),
        apkUrl: data.apkUrl,
        fileSizeMb: Number(data.fileSizeMb ?? 1),
        sha256: String(data.sha256 ?? ''),
      };
    }
  }

  throw new Error('Téléversement interrompu.');
}
