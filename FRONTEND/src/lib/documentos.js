// Formatos de documentos clínicos permitidos (RF-4.3) y utilidades de carga y descarga.
import { api } from "./api";

export const MAX_ARCHIVOS = 10;
export const MAX_MB = 10;

// Mismos formatos que valida el backend por firma de contenido
export const FORMATOS_ACEPTADOS = {
  "application/pdf": [".pdf"],
  "application/msword": [".doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.ms-powerpoint": [".ppt"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
};

export const TEXTO_FORMATOS = "PDF, Word (DOC/DOCX), PowerPoint (PPT/PPTX), JPG o PNG";

// Mensajes claros para los archivos que el selector rechaza antes de subirlos
export function describirRechazos(rechazos) {
  return rechazos.map(({ file, errors }) => {
    const motivo = errors.some((e) => e.code === "file-too-large")
      ? `supera ${MAX_MB} MB`
      : errors.some((e) => e.code === "too-many-files")
        ? `se pueden subir como máximo ${MAX_ARCHIVOS} archivos a la vez`
        : `formato no permitido (use ${TEXTO_FORMATOS})`;
    return `${file.name}: ${motivo}`;
  });
}

// Sube uno o varios archivos a un examen en una sola operación (ERS v2.0)
export function subirDocumentos(examenId, archivos) {
  const formData = new FormData();
  archivos.forEach((a) => formData.append("documentos", a));
  formData.append("examen_medico_id", examenId);
  return api.post("/documentos", formData, { headers: { "Content-Type": "multipart/form-data" } });
}

// Descarga un documento con el MISMO nombre que se muestra en pantalla (INC-43)
export async function descargarDocumento(documento) {
  const response = await api.get(`/documentos/${documento.id}`, { responseType: "blob" });
  const url = window.URL.createObjectURL(new Blob([response.data], { type: response.headers["content-type"] }));
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", documento.nombre_archivo || `documento-${documento.id}`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export const tamanoLegible = (bytes) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
