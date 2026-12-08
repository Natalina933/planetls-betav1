"use client";

import Image from "next/image";
import { useId } from "react";
import { FiCamera, FiStar, FiTrash2 } from "react-icons/fi";
import { toHousingPhotoUrl } from "@/app/lib/housingPhotoUrl";
import styles from "./HousingPhotoManager.module.scss";

type Props = {
  editing: boolean;
  photos: string[];
  primaryPhoto: string | null;
  housingId: string | number;
  uploading?: boolean;
  title?: string;
  helperText?: string;
  uploadAccept?: string;
  onUpload: (files: FileList | null) => void | Promise<void>;
  onSetPrimary: (photo: string) => void;
  onRemove: (photo: string) => void | Promise<void>;
};

export default function HousingPhotoManager({
  editing,
  photos,
  primaryPhoto,
  housingId,
  uploading = false,
  title = "Photos du logement",
  helperText = "Ajoutez plusieurs photos du logement et choisissez celle qui sera mise en avant.",
  uploadAccept,
  onUpload,
  onSetPrimary,
  onRemove,
}: Props) {
  const helperId = useId();

  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        <div>
          <p className={styles.title}>{title}</p>
          <p id={helperId} className={styles.helper}>{helperText}</p>
        </div>

        {editing ? (
          <label className={uploadAccept ? `${styles.uploadButton} ${styles.keyboardUpload}` : styles.uploadButton}>
            <FiCamera aria-hidden="true" />
            {uploading ? (uploadAccept ? "Envoi en cours…" : "Upload...") : "Ajouter des photos"}
            <input
              type="file"
              accept={uploadAccept ?? "image/*"}
              multiple
              hidden={!uploadAccept}
              className={uploadAccept ? styles.fileInput : undefined}
              disabled={Boolean(uploadAccept && uploading)}
              aria-describedby={uploadAccept ? helperId : undefined}
              onChange={(event) => {
                void onUpload(event.currentTarget.files);
                if (uploadAccept) event.currentTarget.value = "";
              }}
            />
          </label>
        ) : null}
      </div>

      {photos.length === 0 ? (
        <p className={styles.empty}>Aucune photo ajoutée pour le moment.</p>
      ) : (
        <div className={styles.grid}>
          {photos.map((photo, index) => {
            const isPrimary = primaryPhoto === photo;

            return (
              <div className={styles.card} key={`${photo}-${index}`}>
                <Image
                  src={toHousingPhotoUrl(photo, housingId)}
                  alt={`Photo ${index + 1} du logement`}
                  className={styles.image}
                  width={800}
                  height={600}
                  unoptimized
                />
                {isPrimary ? <span className={styles.badge}>Principale</span> : <span className={styles.badge}>Photo</span>}
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => onSetPrimary(photo)}
                    disabled={!editing || isPrimary}
                    aria-label={uploadAccept ? (isPrimary ? `Photo ${index + 1} principale` : `Définir la photo ${index + 1} comme principale`) : undefined}
                  >
                    <FiStar /> Principale
                  </button>
                  {editing ? (
                    <button type="button" className={styles.danger} aria-label={uploadAccept ? `Retirer la photo ${index + 1}` : undefined} onClick={() => void onRemove(photo)}>
                      <FiTrash2 /> Retirer
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
