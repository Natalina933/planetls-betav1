"use client";

import { useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft, Building2, Camera, ChevronRight, Home, MapPin, Save, Sparkles, Users } from "lucide-react";
import HousingPhotoManager from "./HousingPhotoManager";
import { HousingMultiChoice, HousingPlatformChoices } from "./HousingMultiChoice";
import { HOUSING_EQUIPMENT_LABELS } from "@/app/lib/housingEquipmentCatalog";
import { validateHousingChoices } from "@/types/housing";
import { removeHousingPhoto } from "@/app/lib/housingPhotoUrl";
import { type FormState, buildCreateLogementPayload, validateCreateLogementForm } from "@/app/dashboard/concierge/logements/create/createLogementHelpers";
import overviewStyles from "./OwnerHousingOverview.module.scss";
import styles from "./CreateHousingForm.module.scss";

type Props = { redirectPath: string };
const initialForm: FormState = { name: "", propertyType: "Appartement", description: "", surface: "", capacity: "", bedrooms: "", equipments: "", address: "", city: "", platform: "", platforms: [], amenityList: [], photo: "", photos: [], status: "pret" };
const commonEquipment = HOUSING_EQUIPMENT_LABELS.filter((item) =>
  ["Wi-Fi", "Climatisation", "Télévision", "Lave-linge", "Lave-vaisselle", "Piscine", "Parking privé", "Boîte à clés"].includes(item),
);
// Mirrors the housing photos route and its bucket configuration.
const photoFormats = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const photoMaxMiB = 8;

export default function CreateHousingForm({ redirectPath }: Props) {
  const router = useRouter();
  const { data: session } = useSession();
  const [form, setForm] = useState<FormState>(initialForm);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [error, setError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [success, setSuccess] = useState("");
  const housingPhotos = form.photos ?? (form.photo ? [form.photo] : []);

  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
  };

  const uploadHousingPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const selected = Array.from(files);
    const invalidFile = selected.find((file) => !photoFormats.includes(file.type) || file.size > photoMaxMiB * 1024 * 1024);
    if (invalidFile) {
      setPhotoError(`« ${invalidFile.name} » : choisissez un fichier JPG, PNG ou WebP de ${photoMaxMiB} Mo maximum.`);
      return;
    }

    const uploadedPaths: string[] = [];
    try {
      setPhotoUploading(true);
      setPhotoError("");
      for (const file of selected) {
        const data = new FormData(); data.append("file", file); data.append("housingId", "draft");
        const response = await fetch("/api/housing/photos", { method: "POST", body: data });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || typeof payload?.path !== "string") throw new Error("Échec de l’envoi.");
        uploadedPaths.push(payload.path);
      }
    } catch {
      const failedFile = selected[uploadedPaths.length];
      setPhotoError(`Impossible d’envoyer « ${failedFile.name} ». Réessayez en sélectionnant les photos qui manquent dans la galerie.`);
    } finally {
      if (uploadedPaths.length) {
        setForm((previous) => ({
          ...previous,
          photo: previous.photo || uploadedPaths[0],
          photos: [...(previous.photos ?? []), ...uploadedPaths],
        }));
      }
      setPhotoUploading(false);
    }
  };

  const setPrimaryHousingPhoto = (photo: string) => setForm((previous) => { const current = previous.photos ?? (previous.photo ? [previous.photo] : []); return { ...previous, photo, photos: [photo, ...current.filter((item) => item !== photo)] }; });
  const removePhoto = async (photo: string) => {
    setPhotoError("");
    try { await removeHousingPhoto(photo, "draft"); }
    catch { setPhotoError("Impossible de retirer cette photo. Réessayez."); return; }
    setForm((previous) => { const photos = (previous.photos ?? (previous.photo ? [previous.photo] : [])).filter((item) => item !== photo); return { ...previous, photo: previous.photo === photo ? photos[0] ?? "" : previous.photo, photos }; });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const userId = session?.user?.id;
    const validationError = validateCreateLogementForm(form, userId) ??
      validateHousingChoices(form.platforms, form.amenityList, form.platform);
    if (validationError) { setError(validationError); setSuccess(""); return; }
    setSaving(true); setError(""); setSuccess("");
    try {
      const response = await fetch("/api/housing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildCreateLogementPayload(form, userId!)) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result?.error === "string" ? result.error : "Impossible de créer le logement");
      setSubmitted(true); setSuccess("Logement enregistré avec succès. Redirection en cours…"); router.push(redirectPath); router.refresh();
    } catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Erreur inconnue"); }
    finally { setSaving(false); }
  };

  const requiredCompleted = [form.name, form.city, form.address].filter((value) => value.trim()).length;
  const progress = Math.round((requiredCompleted / 3) * 100);
  const sectionTitle = (icon: ReactNode, title: string, helper: string) => <header className={styles.sectionHeading}><span className={styles.sectionIcon} aria-hidden="true">{icon}</span><div><h2>{title}</h2><p>{helper}</p></div></header>;

  return <div className={styles.page}>
    <header className={overviewStyles.masthead}>
      <div>
        <p className={overviewStyles.breadcrumb}>Propriétaire <span aria-hidden="true">›</span> Logements</p>
        <h1>Ajouter un logement</h1>
        <p className={overviewStyles.statusLine}>Vous pourrez compléter la fiche après sa création.</p>
      </div>
      <Link href={redirectPath} className={styles.backLink}><ArrowLeft size={15} aria-hidden="true" /> Retour aux logements</Link>
    </header>

    <form onSubmit={handleSubmit} className={styles.formLayout}>
      <div className={styles.formColumn}>
        <section className={styles.formSection}>
          {sectionTitle(<Home size={19} />, "Informations essentielles", "Renseignez le nom, l’adresse et la ville du logement. L’astérisque indique un champ obligatoire.")}
          <div className={styles.fields}>
            <label className={styles.fieldWide}><span>Nom du logement <b>*</b></span><input id="name" name="name" value={form.name} onChange={handleChange} required placeholder="Ex. Villa des Pins" /></label>
            <label><span>Adresse <b>*</b></span><input id="address" name="address" value={form.address} onChange={handleChange} required placeholder="Ex. 123 route des Pins" /></label>
            <label><span>Ville <b>*</b></span><input id="city" name="city" value={form.city} onChange={handleChange} required placeholder="Ex. Sainte-Maxime" /></label>
          </div>
          <div className={styles.progress}>
            <progress aria-label="Progression des informations essentielles" value={progress} max={100} />
            <span>{requiredCompleted} sur 3 renseignées</span>
          </div>
        </section>

        <section className={styles.formSection}>
          {sectionTitle(<Users size={19} />, "Configuration et statut", "La surface et le nombre de chambres sont requis à l’enregistrement. La capacité maximale est facultative.")}
          <div className={styles.fieldsThree}>
            <label><span>Type de bien</span><select name="propertyType" id="propertyType" value={form.propertyType} onChange={handleChange}><option>Appartement</option><option>Maison</option><option>Villa</option><option>Studio</option><option>Loft</option></select></label>
            <label className={styles.fieldWide}><span>Statut initial</span><select name="status" id="status" value={form.status} onChange={handleChange} aria-describedby="housing-status-help"><option value="pret">Prêt</option><option value="menage">Ménage en cours</option><option value="arrivee">Arrivée du jour</option><option value="depart">Départ du jour</option></select></label>
            <p id="housing-status-help" className={`${styles.fieldFull} ${styles.fieldHelp}`}>« Prêt » indique que le logement peut accueillir un séjour. « Brouillon » désigne une fiche encore en préparation.</p>
            <label><span>Surface (m²) <b>*</b></span><input type="number" id="surface" name="surface" value={form.surface} onChange={handleChange} required min="1" placeholder="180" /></label>
            <label><span>Capacité maximale</span><input type="number" id="capacity" name="capacity" value={form.capacity} onChange={handleChange} min="1" placeholder="6" /></label>
            <label><span>Chambres <b>*</b></span><input type="number" id="bedrooms" name="bedrooms" value={form.bedrooms} onChange={handleChange} required min="0" placeholder="3" /></label>
          </div>
          <HousingPlatformChoices selected={form.platforms ?? []} primary={form.platform}
            onChange={(platforms, platform) => setForm((previous) => ({ ...previous, platforms, platform }))} />
        </section>

        <section className={styles.formSection}>
          {sectionTitle(<Sparkles size={19} />, "Description et équipements", "Ces informations sont facultatives.")}
          <div className={styles.fields}>
            <label className={styles.fieldFull}><span>Description</span><textarea id="description" name="description" value={form.description} onChange={handleChange} rows={4} placeholder="Décrivez l’ambiance, la situation et les points forts du logement…" /></label>
          </div>
          <HousingMultiChoice title="Équipements principaux" options={commonEquipment} selected={form.amenityList ?? []}
            customLabel="Autre équipement" onChange={(amenityList) => setForm((previous) => ({ ...previous, amenityList }))} />
        </section>
        <section className={styles.formSection} aria-labelledby="housing-gallery">
          <header className={styles.sectionHeading}><span className={styles.sectionIcon} aria-hidden="true"><Camera size={19} /></span><div><h2 id="housing-gallery">Photos du logement</h2><p>Facultatif. Sélectionnez plusieurs photos, choisissez la principale ou retirez celles dont vous n’avez pas besoin.</p></div></header>
          <HousingPhotoManager editing photos={housingPhotos} primaryPhoto={form.photo ?? null} housingId="draft" uploading={photoUploading} title="Galerie photos" helperText={`JPG, PNG ou WebP. ${photoMaxMiB} Mo maximum par photo.`} uploadAccept={photoFormats.join(",")} onUpload={uploadHousingPhotos} onSetPrimary={setPrimaryHousingPhoto} onRemove={removePhoto} />
          {photoError && <p className={styles.errorMessage} role="alert">{photoError}</p>}
        </section>
      </div>

      <aside className={styles.summaryColumn}>
        <section className={styles.summaryCard}><p className={styles.eyebrow}>Aperçu de la fiche</p><div className={styles.summaryHome}><span aria-hidden="true"><Building2 size={22} /></span><div><small>{form.propertyType}</small><h2>{form.name.trim() || "Votre logement"}</h2><p><MapPin size={13} aria-hidden="true" /> {form.city.trim() || "Ville à renseigner"}</p></div></div>
          <dl><div><dt>Adresse</dt><dd>{form.address.trim() || "À renseigner"}</dd></div><div><dt>Surface</dt><dd>{form.surface ? `${form.surface} m²` : "À renseigner"}</dd></div></dl>
        </section>
      </aside>

      <footer className={styles.formFooter} onFocus={(event) => {
        if (event.target.matches(":focus-visible") && window.matchMedia("(max-width: 760px)").matches) {
          event.target.scrollIntoView({ block: "nearest" });
        }
      }}>
        <Link href={redirectPath} className={styles.cancelButton}>Annuler</Link>
        <button type="submit" className={styles.saveButton} disabled={saving || photoUploading}><Save size={16} /> {saving ? "Enregistrement…" : "Créer le logement"}<ChevronRight size={16} /></button>
        {submitted ? <p className={styles.successMessage}>Logement enregistré avec succès.</p> : null}
        {success ? <p className={styles.successMessage}>{success}</p> : null}
        {error ? <p className={styles.errorMessage} role="alert">{error}</p> : null}
      </footer>
    </form>
  </div>;
}
