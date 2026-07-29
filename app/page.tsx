"use client";

import React, { useState, useRef, useEffect } from "react";
import { 
  Upload, 
  Image as ImageIcon, 
  Sparkles, 
  Download, 
  RefreshCw, 
  Check, 
  Copy, 
  ArrowRight, 
  Eye, 
  Car, 
  SlidersHorizontal,
  FileCode,
  Info,
  Folder,
  Mail,
  LogOut,
  Calculator,
  ShieldAlert,
  ChevronRight,
  ExternalLink,
  Coins,
  Languages,
  Globe,
  Share2,
  Trash2,
  Play,
  Layers
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import type { Session, User } from "@supabase/supabase-js";
import { hasSupabaseConfig, supabase } from "@/lib/supabase";
import {
  createGenerationJob,
  loadGenerationHistory,
  markGenerationJobFailed,
  type GenerationHistoryItem,
} from "@/lib/studio-generations";
import {
  KAN_ADMIN_ORIGIN,
  KAN_PHOTO_INTENT_STORAGE_KEY,
  KAN_PHOTO_STUDIO_MESSAGES,
  createStoredKanPhotoIntent,
  getKanPhotoRequest,
  groupKanPhotoSaveItems,
  isTrustedKanSessionError,
  isTrustedKanSessionMessage,
  type KanPhotoSelection,
  normalizeKanPhotoSelection,
  readStoredKanPhotoIntent,
} from "@/lib/kan-photo-bridge";

const generationRequiresAuth = process.env.NEXT_PUBLIC_GENERATION_REQUIRES_AUTH === "true";
const usesPersistentGenerationApi = process.env.NEXT_PUBLIC_STATIC_PHP_API === "true";
const generationEndpoint = usesPersistentGenerationApi ? "/api/generate.php" : "/api/generate";
const healthEndpoint = usesPersistentGenerationApi ? "/api/health.php" : "/api/health";
const kanAdminApiOrigin = KAN_ADMIN_ORIGIN;
const KAN_AUTOMOTIVE_DEFAULT_PLATE_HOLDER = "/assets/kan-automotive-licenseplate.png";

const GOOGLE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/gmail.send",
].join(" ");

const IMAGE_PRICING_USD = {
  "1K": 0.067,
  "2K": 0.101,
  "4K": 0.151,
} as const;

const getImagePriceUsd = (size: string) =>
  IMAGE_PRICING_USD[size as keyof typeof IMAGE_PRICING_USD] ?? IMAGE_PRICING_USD["1K"];

type EditMode = "showroom" | "plate-only";

interface BatchItem {
  id: string;
  name: string;
  preview: string;
  status: "pending" | "processing" | "success" | "failed";
  progress: number;
  resultImage?: string;
  error?: string;
  occasionId?: string;
  imageIndex?: number;
  savedToKan?: boolean;
  saveError?: string;
  generationJobId?: string;
}

interface OccasionPhotoContext {
  occasionId: string;
  imageIndex: number;
  label: string;
}

export default function AutoShowroomPage() {
  // Input states
  const [carImage, setCarImage] = useState<string>("");
  // Kan Automotive gebruikt standaard altijd de vaste merkplaathouder.
  const [plateHolderImage, setPlateHolderImage] = useState<string>(KAN_AUTOMOTIVE_DEFAULT_PLATE_HOLDER);
  const [editMode, setEditMode] = useState<EditMode>("showroom");
  const [imageSize, setImageSize] = useState<string>("1K");
  const [customPrompt, setCustomPrompt] = useState<string>("");

  // Batch processing states
  const [batchMode, setBatchMode] = useState<boolean>(false);
  const [batchQueue, setBatchQueue] = useState<BatchItem[]>([]);
  const [isProcessingBatch, setIsProcessingBatch] = useState<boolean>(false);
  const [kanPhotoSelection, setKanPhotoSelection] = useState<KanPhotoSelection[]>([]);
  const [isSavingBatchToKan, setIsSavingBatchToKan] = useState<boolean>(false);
  const [kanBatchSaveMessage, setKanBatchSaveMessage] = useState<string>("");

  // Social media sharing states
  const [socialCopyLoading, setSocialCopyLoading] = useState<boolean>(false);
  const [socialCopySuccess, setSocialCopySuccess] = useState<boolean>(false);

  // History states
  const [historyList, setHistoryList] = useState<GenerationHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);

  // Ref
  const batchInputRef = useRef<HTMLInputElement>(null);

  // Three separate background slots (empty initially)
  const [frontBg, setFrontBg] = useState<string>("");
  const [leftBg, setLeftBg] = useState<string>("");
  const [rightBg, setRightBg] = useState<string>("");

  // Checkboxes for background upload mapping
  const [applyToFrontaal, setApplyToFrontaal] = useState<boolean>(true);
  const [applyToLinkerhoek, setApplyToLinkerhoek] = useState<boolean>(false);
  const [applyToRechterhoek, setApplyToRechterhoek] = useState<boolean>(false);

  // UI Selection states
  const [selectedBgPreset, setSelectedBgPreset] = useState<string>("showroom_front");

  // Derived state to avoid react-hooks/set-state-in-effect issues and simplify sync
  const getActiveBackgroundImage = () => {
    if (selectedBgPreset === "showroom_front") return frontBg;
    if (selectedBgPreset === "showroom_left") return leftBg;
    if (selectedBgPreset === "showroom_right") return rightBg;
    return "";
  };
  const backgroundImage = getActiveBackgroundImage();

  // Google Translate Integration
  useEffect(() => {
    // 1. Always define/expose the global initialization callback
    // @ts-ignore
    window.googleTranslateElementInit = () => {
      try {
        // @ts-ignore
        if (window.google && window.google.translate && window.google.translate.TranslateElement) {
          // @ts-ignore
          new window.google.translate.TranslateElement({
            pageLanguage: "nl",
            layout: 0,
          }, "google_translate_element");
        }
      } catch (e) {
        console.error("Google Translate initialization error:", e);
      }
    };

    // 2. Check if already loaded in window
    // @ts-ignore
    if (window.google && window.google.translate && window.google.translate.TranslateElement) {
      try {
        // @ts-ignore
        window.googleTranslateElementInit();
      } catch (e) {
        console.warn("Retrying Google Translate init:", e);
      }
    } else {
      // 3. Otherwise, check script presence and inject
      const id = "google-translate-script";
      if (!document.getElementById(id)) {
        const script = document.createElement("script");
        script.id = id;
        script.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
        script.async = true;
        script.defer = true;
        document.body.appendChild(script);
      }
    }
  }, []);

  // Output states
  const [resultImage, setResultImage] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingStep, setLoadingStep] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [success, setSuccess] = useState<boolean>(false);
  const [imageApiConfigured, setImageApiConfigured] = useState<boolean | null>(null);

  // Active tab for the Developer / API section
  const [apiTab, setApiTab] = useState<"curl" | "node" | "python">("curl");
  const [copiedText, setCopiedText] = useState<string>("");
  const [apiOrigin, setApiOrigin] = useState<string>("");

  // Google OAuth via Supabase Auth
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authAccessToken, setAuthAccessToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [workspaceScopesGranted, setWorkspaceScopesGranted] = useState<boolean>(false);
  const [occasionPhotoContext, setOccasionPhotoContext] = useState<OccasionPhotoContext | null>(null);
  const [occasionPhotoLoading, setOccasionPhotoLoading] = useState<boolean>(false);
  const [isSavingToKanOccasion, setIsSavingToKanOccasion] = useState<boolean>(false);
  const [kanOccasionSaveMessage, setKanOccasionSaveMessage] = useState<string>("");
  const isKanAdmin = user?.app_metadata?.app_role === "admin";
  const googleProviders = Array.isArray(user?.app_metadata?.providers)
    ? user.app_metadata.providers
    : [];
  const isGoogleAuthenticated = user?.app_metadata?.provider === "google"
    || googleProviders.includes("google");

  // Google Drive & Gmail Actions states
  const [isSavingToDrive, setIsSavingToDrive] = useState<boolean>(false);
  const [driveFileUrl, setDriveFileUrl] = useState<string | null>(null);
  const [driveSaveError, setDriveSaveError] = useState<string>("");

  const [isSendingEmail, setIsSendingEmail] = useState<boolean>(false);
  const [emailSent, setEmailSent] = useState<boolean>(false);
  const [emailError, setEmailError] = useState<string>("");
  const [recipientEmail, setRecipientEmail] = useState<string>("");
  const [emailSubject, setEmailSubject] = useState<string>("");
  const [emailMessage, setEmailMessage] = useState<string>("");

  // Cost Calculator states
  const [monthlyVehicles, setMonthlyVehicles] = useState<number>(80);
  const [processedThisSession, setProcessedThisSession] = useState<number>(0);
  const [costThisSession, setCostThisSession] = useState<number>(0);

  // Before/After comparison view: "side-by-side" or "slider"
  const [viewMode, setViewMode] = useState<"side" | "slider">("side");
  const [sliderPosition, setSliderPosition] = useState<number>(50);
  const sliderContainerRef = useRef<HTMLDivElement>(null);

  // File input refs
  const carInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const plateInputRef = useRef<HTMLInputElement>(null);

  // Set Origin
  useEffect(() => {
    const handle = requestAnimationFrame(() => {
      setApiOrigin(window.location.origin);
    });
    return () => cancelAnimationFrame(handle);
  }, []);

  useEffect(() => {
    if (!authAccessToken || !isKanAdmin || !isGoogleAuthenticated) {
      setImageApiConfigured(null);
      return;
    }
    const controller = new AbortController();
    void fetch(healthEndpoint, {
      cache: "no-store",
      signal: controller.signal,
      headers: { Authorization: `Bearer ${authAccessToken}` },
    })
      .then((response) => response.json())
      .then((health) => setImageApiConfigured(Boolean(health.imageGenerationConfigured)))
      .catch((healthError) => {
        if (healthError?.name !== "AbortError") setImageApiConfigured(false);
    });
    return () => controller.abort();
  }, [authAccessToken, isGoogleAuthenticated, isKanAdmin]);

  // Monitor Supabase Auth state and retain the short-lived Google provider token.
  useEffect(() => {
    try {
      setWorkspaceScopesGranted(sessionStorage.getItem("workspace_scopes_granted") === "true");
      if (!getKanPhotoRequest(window.location.search)) {
        const storedIntent = readStoredKanPhotoIntent(
          sessionStorage.getItem(KAN_PHOTO_INTENT_STORAGE_KEY),
        );
        if (storedIntent) {
          window.history.replaceState(null, "", `${window.location.pathname}${storedIntent}${window.location.hash}`);
        }
        sessionStorage.removeItem(KAN_PHOTO_INTENT_STORAGE_KEY);
      }
    } catch {
      setWorkspaceScopesGranted(false);
    }
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    // Supabase's browser OAuth flow can briefly return tokens in the URL fragment.
    // Remove that fragment immediately after the client has started processing it.
    if (/(?:access_token|provider_token|refresh_token)=/.test(window.location.hash)) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }

    const applySession = (session: Session | null) => {
      setUser(session?.user ?? null);
      setToken(session?.provider_token ?? null);
      setAuthAccessToken(session?.access_token ?? null);
      if (session?.user.email) setRecipientEmail(session.user.email);
      setAuthLoading(false);
    };

    void supabase.auth.getSession()
      .then(({ data }) => applySession(data.session))
      .catch(() => applySession(null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => applySession(session));

    return () => data.subscription.unsubscribe();
  }, []);

  // Kan Automotive opent Studio in een ander origin. Supabase-browseropslag
  // wordt daarom niet gedeeld. Deze eenmalige, origin- en nonce-begrensde
  // handshake zet de bestaande Kan-adminsessie lokaal in Studio.
  useEffect(() => {
    const request = getKanPhotoRequest(window.location.search);
    const opener = window.opener;
    if (!supabase || !request?.requestId || !opener) return;
    const supabaseClient = supabase;

    let settled = false;
    const postAck = (ok: boolean, reason?: string) => {
      opener.postMessage({
        type: KAN_PHOTO_STUDIO_MESSAGES.sessionAck,
        requestId: request.requestId,
        ok,
        ...(reason ? { reason } : {}),
      }, KAN_ADMIN_ORIGIN);
    };

    const handleKanSessionMessage = async (event: MessageEvent) => {
      if (settled) return;

      if (isTrustedKanSessionError(event, opener, request.requestId!)) {
        settled = true;
        setError("De Kan-beheerderssessie kon niet worden overgedragen. Log hieronder opnieuw in.");
        return;
      }
      if (!isTrustedKanSessionMessage(event, opener, request.requestId!)) return;

      settled = true;
      setOccasionPhotoLoading(true);
      setError("");
      try {
        const selection = normalizeKanPhotoSelection(event.data.selection, {
          occasionId: request.occasionId,
          imageIndex: request.imageIndex,
        });
        if (selection.length === 0) {
          throw new Error("De geselecteerde Kan-occasionfoto's zijn ongeldig.");
        }
        const { data, error: sessionError } = await supabaseClient.auth.setSession({
          access_token: event.data.accessToken,
          refresh_token: event.data.refreshToken,
        });
        if (sessionError || !data.session) {
          throw new Error("De overgedragen sessie is verlopen.");
        }
        if (data.session.user.app_metadata?.app_role !== "admin") {
          await supabaseClient.auth.signOut();
          throw new Error("Deze sessie heeft geen Kan Automotive-beheerderstoegang.");
        }
        setKanPhotoSelection(selection);
        postAck(true);
      } catch (sessionError: unknown) {
        const reason = sessionError instanceof Error
          ? sessionError.message
          : "De Kan-beheerderssessie kon niet worden gevalideerd.";
        setError(reason);
        setOccasionPhotoLoading(false);
        postAck(false, reason);
      }
    };

    window.addEventListener("message", handleKanSessionMessage);
    opener.postMessage({
      type: KAN_PHOTO_STUDIO_MESSAGES.ready,
      requestId: request.requestId,
    }, KAN_ADMIN_ORIGIN);

    return () => {
      settled = true;
      window.removeEventListener("message", handleKanSessionMessage);
    };
  }, []);

  // Wanneer de Kan-admin een specifieke occasionfoto opent, laden we die alleen
  // met de bestaande Supabase-adminsessie. Er worden geen tokens of afbeeldingen
  // in de URL opgenomen.
  useEffect(() => {
    if (!supabase || !authAccessToken || !isKanAdmin) return;
    const supabaseClient = supabase;

    const request = getKanPhotoRequest(window.location.search);
    const selection = kanPhotoSelection.length > 0
      ? kanPhotoSelection
      : request
        ? [{ occasionId: request.occasionId, imageIndex: request.imageIndex }]
        : [];
    if (selection.length === 0) return;

    let cancelled = false;
    setOccasionPhotoLoading(true);
    setKanOccasionSaveMessage("");

    void (async () => {
      try {
        const occasionIds = [...new Set(selection.map((item) => item.occasionId))];
        const { data, error } = await supabaseClient
          .from("occasions")
          .select("id, brand, model, year, images")
          .in("id", occasionIds);
        if (cancelled) return;
        if (error || !Array.isArray(data)) {
          throw new Error("De geselecteerde occasionfoto kon niet worden geladen.");
        }

        const loadedItems = selection.map((selected, index) => {
          const occasion = data.find((item) => item.id === selected.occasionId);
          const storedImage = occasion?.images?.[selected.imageIndex];
          if (!occasion || typeof storedImage !== "string" || !storedImage) {
            throw new Error(`Foto ${selected.imageIndex + 1} van een geselecteerde occasion ontbreekt.`);
          }
          const publicImage = /^https:\/\//i.test(storedImage)
            ? storedImage
            : supabaseClient.storage.from("occasion-images").getPublicUrl(storedImage).data.publicUrl;
          if (!publicImage) throw new Error("Een geselecteerde occasionfoto heeft geen geldige URL.");
          const label = [occasion.year, occasion.brand, occasion.model].filter(Boolean).join(" ") || "occasion";
          return {
            id: `kan-${occasion.id}-${selected.imageIndex}-${index}`,
            name: `${label} · foto ${selected.imageIndex + 1}`,
            preview: publicImage,
            status: "pending" as const,
            progress: 0,
            occasionId: occasion.id,
            imageIndex: selected.imageIndex,
          };
        });
        if (loadedItems.length > 1) {
          setBatchMode(true);
          setEditMode("plate-only");
          setBatchQueue(loadedItems);
          setOccasionPhotoContext(null);
          setCarImage("");
          setResultImage("");
          setSuccess(false);
          setKanBatchSaveMessage("");
        } else {
          const item = loadedItems[0];
          setBatchMode(false);
          setEditMode("plate-only");
          setCarImage(item.preview);
          setResultImage("");
          setSuccess(false);
          setOccasionPhotoContext({
            occasionId: item.occasionId!,
            imageIndex: item.imageIndex!,
            label: item.name.replace(/ · foto \d+$/, ""),
          });
        }
      } catch (contextError: unknown) {
        if (!cancelled) {
          setError(contextError instanceof Error ? contextError.message : "Occasionfoto laden is mislukt.");
        }
      } finally {
        if (!cancelled) setOccasionPhotoLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authAccessToken, isKanAdmin, kanPhotoSelection]);

  // Dynamically load Google API client and Picker
  useEffect(() => {
    const id = "google-gapi-script";
    let script = document.getElementById(id) as HTMLScriptElement;
    if (!script) {
      script = document.createElement("script");
      script.id = id;
      script.src = "https://apis.google.com/js/api.js";
      script.async = true;
      script.defer = true;
      script.onload = () => {
        // @ts-ignore
        if (window.gapi) {
          try {
            // @ts-ignore
            window.gapi.load("picker", () => {
              console.log("Google Picker API loaded successfully");
            });
          } catch (e) {
            console.error("Gapi load picker error:", e);
          }
        }
      };
      document.body.appendChild(script);
    } else {
      // @ts-ignore
      if (window.gapi) {
        try {
          // @ts-ignore
          window.gapi.load("picker", () => {
            console.log("Google Picker API loaded successfully");
          });
        } catch (e) {
          console.error("Gapi load picker error:", e);
        }
      }
    }
  }, []);

  // Een gewone login vraagt alleen om identiteit. Drive/Gmail worden pas apart
  // gemachtigd wanneer de gebruiker die optionele functies daadwerkelijk opent.
  const handleGoogleLogin = async (withWorkspaceScopes = false) => {
    setIsLoggingIn(true);
    setError("");
    try {
      if (!supabase || !hasSupabaseConfig) {
        throw new Error("Supabase-configuratie ontbreekt. Start de Kan Automotive-configuratie via BWS.");
      }

      if (withWorkspaceScopes) {
        try {
          sessionStorage.setItem("workspace_scopes_granted", "true");
        } catch {
          // De login mag niet falen wanneer browseropslag geblokkeerd is.
        }
      }

      const photoIntent = createStoredKanPhotoIntent(window.location.search);
      if (photoIntent) {
        try {
          sessionStorage.setItem(KAN_PHOTO_INTENT_STORAGE_KEY, photoIntent);
        } catch {
          // De login blijft werken; alleen de occasioncontext moet dan opnieuw worden geopend.
        }
      }

      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
          ...(withWorkspaceScopes ? { scopes: GOOGLE_OAUTH_SCOPES } : {}),
        },
      });
      if (authError) throw authError;
    } catch (err: any) {
      console.error(err);
      setError("Inloggen met Google mislukt: " + (err.message || err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      if (supabase) await supabase.auth.signOut();
      setToken(null);
      setAuthAccessToken(null);
      setUser(null);
      setWorkspaceScopesGranted(false);
      try {
        sessionStorage.removeItem("workspace_scopes_granted");
      } catch {
        // Geen actie nodig wanneer browseropslag geblokkeerd is.
      }
      setDriveFileUrl(null);
      setEmailSent(false);
    } catch (err: any) {
      console.error(err);
    }
  };

  // Google Picker Trigger
  const handleOpenGooglePicker = () => {
    if (!token) {
      setError("U moet eerst inloggen met Google om bestanden uit Drive te kunnen selecteren.");
      return;
    }

    // @ts-ignore
    if (!window.google || !window.google.picker) {
      setError("Google Drive-koppeling laadt nog. Probeer het over een paar seconden opnieuw.");
      return;
    }

    try {
      // @ts-ignore
      const pickerOrigin = window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
        // @ts-ignore
        ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
        : window.location.origin;

      // @ts-ignore
      const docsView = new google.picker.DocsView(google.picker.ViewId.DOCS)
        .setMimeTypes("image/png,image/jpeg,image/webp,image/avif");

      // @ts-ignore
      const picker = new google.picker.PickerBuilder()
        .addView(docsView)
        .setOAuthToken(token)
        .setCallback(pickerCallback)
        .setOrigin(pickerOrigin)
        .build();
      picker.setVisible(true);
    } catch (err: any) {
      console.error(err);
      setError("Kon de Google Drive Picker niet laden. Probeer opnieuw in te loggen.");
    }
  };

  const pickerCallback = async (data: any) => {
    if (data && data.action === "picked") {
      const file = data.docs[0];
      const fileId = file.id;
      try {
        setLoading(true);
        setLoadingStep("Bestand ophalen van Google Drive...");
        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) throw new Error("Drive ophaalfout");
        const blob = await res.blob();
        const base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.readAsDataURL(blob);
          reader.onloadend = () => resolve(reader.result as string);
        });
        const optimized = await resizeImageIfNeeded(base64);
        setCarImage(optimized);
        setResultImage("");
        setSuccess(false);
        setError("");
      } catch (err: any) {
        console.error(err);
        setError("Fout bij het laden van afbeelding uit Google Drive.");
      } finally {
        setLoading(false);
        setLoadingStep("");
      }
    }
  };

  // Save Result to Google Drive
  const handleSaveToDrive = async () => {
    if (!token) {
      setDriveSaveError("U moet eerst inloggen met Google om op te slaan in Google Drive.");
      return;
    }
    if (!resultImage) return;

    setIsSavingToDrive(true);
    setDriveSaveError("");
    setDriveFileUrl(null);

    try {
      // 1. Search for folder "Smart Cardealer Studio Showroom"
      const searchRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=name='Smart Cardealer Studio Showroom' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!searchRes.ok) {
        const errorText = await searchRes.text();
        throw new Error(`Google Drive zoekfout: ${searchRes.status} ${searchRes.statusText} - ${errorText}`);
      }

      const searchData = await searchRes.json();
      let folderId = "";

      if (searchData.files && searchData.files.length > 0) {
        folderId = searchData.files[0].id;
      } else {
        // Create Folder
        const folderCreateRes = await fetch("https://www.googleapis.com/drive/v3/files", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            name: "Smart Cardealer Studio Showroom",
            mimeType: "application/vnd.google-apps.folder"
          })
        });

        if (!folderCreateRes.ok) {
          const errorText = await folderCreateRes.text();
          throw new Error(`Google Drive folder aanmaken mislukt: ${folderCreateRes.status} ${folderCreateRes.statusText} - ${errorText}`);
        }

        const folderData = await folderCreateRes.json();
        folderId = folderData.id;
      }

      if (!folderId) {
        throw new Error("Kon de Google Drive folder ID niet bepalen of aanmaken.");
      }

      // 2. Upload file (multipart request)
      const base64Content = resultImage.split(",")[1];
      const filename = `occasion_showroom_${Date.now()}.png`;
      const metadata = {
        name: filename,
        mimeType: "image/png",
        parents: [folderId]
      };

      // Convert base64 to Uint8Array for binary upload
      const byteCharacters = atob(base64Content);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);

      const boundary = "drive_upload_boundary";
      const delimiter = `\r\n--${boundary}\r\n`;
      const closeDelimiter = `\r\n--${boundary}--`;

      const blobParts = [
        delimiter,
        "Content-Type: application/json; charset=UTF-8\r\n\r\n",
        JSON.stringify(metadata),
        delimiter,
        "Content-Type: image/png\r\n\r\n",
        byteArray,
        closeDelimiter
      ];

      const multipartBlob = new Blob(blobParts, { type: `multipart/related; boundary=${boundary}` });

      const uploadRes = await fetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`
          },
          body: multipartBlob
        }
      );

      if (!uploadRes.ok) {
        const errorText = await uploadRes.text();
        throw new Error(`Google Drive uploadfout: ${uploadRes.status} ${uploadRes.statusText} - ${errorText}`);
      }

      const uploadData = await uploadRes.json();
      setDriveFileUrl(uploadData.webViewLink);
    } catch (err: any) {
      console.error(err);
      setDriveSaveError(err.message || "Drive upload is mislukt.");
    } finally {
      setIsSavingToDrive(false);
    }
  };

  // Send Gmail Job Notification
  const handleSendGmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setEmailError("U moet eerst inloggen met Google om een e-mail te sturen.");
      return;
    }
    if (!recipientEmail) {
      setEmailError("Vul een geldig e-mailadres in.");
      return;
    }

    setIsSendingEmail(true);
    setEmailError("");
    setEmailSent(false);

    try {
      const subject = emailSubject || "Nieuwe premium occasion showroom render gereed";
      const body = emailMessage || `Beste collega,<br/><br/>De premium showroom render voor uw voertuig is succesvol bewerkt door de AI Studio en staat nu voor u klaar.<br/><br/>Met vriendelijke groet,<br/><strong>Smart Cardealer Studio</strong>`;

      const emailContent = [
        `To: ${recipientEmail}`,
        `Subject: ${subject}`,
        "MIME-Version: 1.0",
        "Content-Type: text/html; charset=utf-8",
        "",
        body
      ].join("\r\n");

      // Robust UTF-8 safe base64url encoding that handles emoji and special characters without using deprecated unescape
      const encoder = new TextEncoder();
      const emailBytes = encoder.encode(emailContent);
      let binaryEmail = "";
      for (let i = 0; i < emailBytes.byteLength; i++) {
        binaryEmail += String.fromCharCode(emailBytes[i]);
      }
      const encodedEmail = btoa(binaryEmail)
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");

      const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ raw: encodedEmail })
      });

      if (!res.ok) {
        let errorMsg = "Kon e-mail niet verzenden via Gmail.";
        try {
          const errDetails = await res.json();
          if (errDetails?.error?.message) {
            errorMsg = `Gmail API Fout: ${errDetails.error.message}`;
          }
        } catch (_) {}
        throw new Error(errorMsg);
      }
      setEmailSent(true);
    } catch (err: any) {
      console.error(err);
      setEmailError(err.message || "Fout bij verzenden van e-mail.");
    } finally {
      setIsSendingEmail(false);
    }
  };

  // Convert File to Base64
  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (error) => reject(error);
    });
  };

  // Client-Side Image Optimizer to prevent huge payloads and 503 errors
  const resizeImageIfNeeded = (base64Str: string, maxDim: number = 1024): Promise<string> => {
    return new Promise((resolve) => {
      if (!base64Str.startsWith("data:")) {
        resolve(base64Str);
        return;
      }
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        const requiresBrowserConversion = /^data:image\/avif;base64,/i.test(base64Str);
        if (!requiresBrowserConversion && width <= maxDim && height <= maxDim) {
          resolve(base64Str);
          return;
        }
        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        } else {
          resolve(base64Str);
        }
      };
      img.onerror = () => resolve(base64Str);
    });
  };

  // Handle Custom File Uploads
  const handleCarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLoading(true);
      setLoadingStep("Afbeelding optimaliseren...");
      try {
        const base64 = await fileToBase64(file);
        const optimized = await resizeImageIfNeeded(base64);
        setCarImage(optimized);
        setResultImage("");
        setSuccess(false);
        setError("");
      } catch (err) {
        setError("Fout bij het uploaden van de occasion afbeelding.");
      } finally {
        setLoading(false);
        setLoadingStep("");
      }
    }
  };

  const handleBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLoading(true);
      setLoadingStep("Achtergrond optimaliseren...");
      try {
        const base64 = await fileToBase64(file);
        const optimized = await resizeImageIfNeeded(base64);
        
        let applied = false;
        if (applyToFrontaal) {
          setFrontBg(optimized);
          applied = true;
        }
        if (applyToLinkerhoek) {
          setLeftBg(optimized);
          applied = true;
        }
        if (applyToRechterhoek) {
          setRightBg(optimized);
          applied = true;
        }

        if (!applied) {
          setError("Kies ten minste één showroom weergave om de achtergrond op toe te passen.");
        } else {
          setError("");
          // Automatically focus the first applied view tab
          if (applyToFrontaal) {
            setSelectedBgPreset("showroom_front");
          } else if (applyToLinkerhoek) {
            setSelectedBgPreset("showroom_left");
          } else if (applyToRechterhoek) {
            setSelectedBgPreset("showroom_right");
          }
        }
      } catch (err) {
        setError("Fout bij het uploaden van de achtergrond.");
      } finally {
        setLoading(false);
        setLoadingStep("");
      }
    }
  };

  const handlePlateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLoading(true);
      setLoadingStep("Plaathouder optimaliseren...");
      try {
        const base64 = await fileToBase64(file);
        const optimized = await resizeImageIfNeeded(base64, 800); // Plate holders are small
        setPlateHolderImage(optimized);
        setError("");
      } catch (err) {
        setError("Fout bij het uploaden van de kentekenplaathouder.");
      } finally {
        setLoading(false);
        setLoadingStep("");
      }
    }
  };

  // Drag and drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDropCar = async (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      setLoading(true);
      setLoadingStep("Afbeelding optimaliseren...");
      try {
        const base64 = await fileToBase64(file);
        const optimized = await resizeImageIfNeeded(base64);
        setCarImage(optimized);
        setResultImage("");
        setSuccess(false);
        setError("");
      } catch (err) {
        setError("Fout bij het verwerken van de gesleepte afbeelding.");
      } finally {
        setLoading(false);
        setLoadingStep("");
      }
    }
  };

  // Run generation model using the optimized base64
  const runGeneration = async () => {
    if (!carImage) {
      setError("Upload eerst een foto van een occasion.");
      return;
    }

    if (editMode === "showroom" && !backgroundImage) {
      setError("Upload eerst een showroom-achtergrond voor de geselecteerde weergave.");
      return;
    }

    if (editMode === "plate-only" && !plateHolderImage) {
      setError("Upload eerst een kentekenplaathouder.");
      return;
    }

    if (generationRequiresAuth && !authAccessToken) {
      setError("Log eerst in met Google voordat u afbeeldingen genereert.");
      return;
    }

    if (generationRequiresAuth && !isKanAdmin) {
      setError("Deze Google-account heeft geen beheerderstoegang tot de Kan Automotive-fotogenerator.");
      return;
    }

    setLoading(true);
    setError("");
    setSuccess(false);

    const steps = editMode === "plate-only" ? [
      "Originele occasionfoto analyseren...",
      "Bestaande kentekenplaat lokaliseren...",
      "Nieuwe kentekenplaathouder positioneren...",
      "Achtergrond en voertuigdetails behouden...",
      "Lichtinval corrigeren en finaliseren..."
    ] : [
      "Afbeelding analyseren en segmenteren...",
      "Achtergrond van de occasion nauwkeurig scheiden...",
      "Auto matchen met showroom-perspectief...",
      "Reflecties en schaduwen op de vloer renderen...",
      "Bestaande kentekenplaat lokaliseren...",
      "Nieuwe kentekenplaathouder positioneren...",
      "Lichtinval corrigeren en finaliseren..."
    ];

    let currentStepIndex = 0;
    setLoadingStep(steps[0]);

    const interval = setInterval(() => {
      currentStepIndex++;
      if (currentStepIndex < steps.length) {
        setLoadingStep(steps[currentStepIndex]);
      }
    }, 1400);

    let generationJobId: string | null = null;
    try {
      if (usesPersistentGenerationApi) {
        if (!supabase || !user) throw new Error("Log opnieuw in om deze generatie in Supabase op te slaan.");
        generationJobId = await createGenerationJob({
          client: supabase,
          userId: user.id,
          editMode,
          imageSize,
          occasionId: occasionPhotoContext?.occasionId,
          imageIndex: occasionPhotoContext?.imageIndex,
          sourceLabel: occasionPhotoContext?.label || "Handmatige Studio-generatie",
        });
      }

      const getBase64Data = async (urlOrBase64: string): Promise<string> => {
        if (urlOrBase64.startsWith("data:")) {
          return urlOrBase64;
        }
        try {
          const res = await fetch(urlOrBase64);
          const blob = await res.blob();
          return new Promise((resolve) => {
            const reader = new FileReader();
            reader.readAsDataURL(blob);
            reader.onloadend = () => resolve(reader.result as string);
          });
        } catch {
          return urlOrBase64;
        }
      };

      const resolvedCar = await getBase64Data(carImage);
      const resolvedBg = editMode === "showroom" ? await getBase64Data(backgroundImage) : "";
      const resolvedPlate = await getBase64Data(plateHolderImage);

      const response = await fetch(generationEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authAccessToken ? { Authorization: `Bearer ${authAccessToken}` } : {}),
        },
        body: JSON.stringify({
          carImage: resolvedCar,
          backgroundImage: resolvedBg,
          plateHolderImage: resolvedPlate,
          imageSize,
          aspectRatio: "16:9",
          editMode,
          customPrompt,
          ...(generationJobId ? { jobId: generationJobId } : {}),
        })
      });

      const data = await response.json();
      clearInterval(interval);

      if (!response.ok || data.error) {
        throw new Error(data.error || "Onbekende fout tijdens genereren.");
      }
      if (usesPersistentGenerationApi && !data.persisted) {
        throw new Error("Het resultaat is niet bevestigd als opgeslagen in Supabase.");
      }

      setResultImage(data.image);
      setSuccess(true);
      await refreshGenerationHistory();
      
      // Update session statistics
      setProcessedThisSession(prev => prev + 1);
      const costPerImage = getImagePriceUsd(imageSize);
      setCostThisSession(prev => parseFloat((prev + costPerImage).toFixed(4)));

      // Pre-fill email message on successful render
      setEmailSubject(`Showroom-foto gereed voor occasion`);
      setEmailMessage(`Beste collega,<br/><br/>De showroom-optimalisatie voor uw occasion is succesvol afgerond door de Smart Cardealer Studio!<br/><br/>U kunt de foto downloaden via ons platform of bekijken in de bijgevoegde Drive folder.<br/><br/>Met vriendelijke groet,<br/><strong>Smart Cardealer Studio</strong>`);
    } catch (err: any) {
      clearInterval(interval);
      const message = err.message || "Er is een fout opgetreden bij het bewerken van de auto. Zorg voor een geldige API-sleutel.";
      if (generationJobId && supabase) {
        await markGenerationJobFailed(supabase, generationJobId, message);
        await refreshGenerationHistory();
      }
      setError(message);
    } finally {
      setLoading(false);
      setLoadingStep("");
    }
  };

  const refreshGenerationHistory = React.useCallback(async () => {
    if (!supabase || !authAccessToken || !isKanAdmin || !isGoogleAuthenticated) {
      setHistoryList([]);
      return;
    }
    setHistoryLoading(true);
    try {
      setHistoryList(await loadGenerationHistory(supabase));
    } catch (historyError) {
      console.error(historyError);
      setError(historyError instanceof Error ? historyError.message : "Supabase-historie kon niet worden geladen.");
    } finally {
      setHistoryLoading(false);
    }
  }, [authAccessToken, isGoogleAuthenticated, isKanAdmin]);

  useEffect(() => {
    void refreshGenerationHistory();
  }, [refreshGenerationHistory]);

  // Social Media clipboard image writer with elegant fallback
  const handleSocialCopy = async () => {
    if (!resultImage) return;
    setSocialCopyLoading(true);
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = resultImage;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });

      // Instagram & Facebook optimized standard 1:1 square canvas (1080x1080)
      const targetSize = 1080;
      const canvas = document.createElement("canvas");
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not create canvas context");

      // Set beautiful background gradient
      const gradient = ctx.createLinearGradient(0, 0, targetSize, targetSize);
      gradient.addColorStop(0, "#0f172a"); // slate-900 (Dark elegant aesthetic)
      gradient.addColorStop(1, "#1e293b"); // slate-800
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, targetSize, targetSize);

      // Add a modern subtle circular glowing radial aura behind the vehicle
      const radialGrad = ctx.createRadialGradient(targetSize/2, targetSize/2, 50, targetSize/2, targetSize/2, 450);
      radialGrad.addColorStop(0, "rgba(59, 130, 246, 0.15)"); // soft blue light
      radialGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = radialGrad;
      ctx.fillRect(0, 0, targetSize, targetSize);

      // Draw subtle accent lines
      ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, targetSize / 2);
      ctx.lineTo(targetSize, targetSize / 2);
      ctx.moveTo(targetSize / 2, 0);
      ctx.lineTo(targetSize / 2, targetSize);
      ctx.stroke();

      // Fit original image (16:9 widescreen) elegantly inside the 1:1 post
      const imgAspect = img.width / img.height;
      let drawWidth = targetSize - 120; // spacious margin
      let drawHeight = drawWidth / imgAspect;

      if (drawHeight > targetSize - 200) {
        drawHeight = targetSize - 200;
        drawWidth = drawHeight * imgAspect;
      }

      const x = (targetSize - drawWidth) / 2;
      const y = (targetSize - drawHeight) / 2 - 20; // slide slightly upwards to fit brand footer

      // Draw shadow behind the car container
      ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
      ctx.shadowBlur = 40;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 20;

      // Draw the image
      ctx.drawImage(img, x, y, drawWidth, drawHeight);

      // Reset shadows for clean typography
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;

      // Draw Premium Border outline for the car
      ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, drawWidth, drawHeight);

      // Branding / Social Share Footer text
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 24px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SMART CARDEALER STUDIO", targetSize / 2, targetSize - 80);

      ctx.fillStyle = "#94a3b8"; // slate-400
      ctx.font = "medium 15px sans-serif";
      ctx.fillText("Aangedreven door SlimmeAutomatisering.nl", targetSize / 2, targetSize - 50);

      // Convert and Copy
      canvas.toBlob(async (blob) => {
        if (!blob) throw new Error("Could not convert canvas to blob");
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blob })
          ]);
          setSocialCopySuccess(true);
          setTimeout(() => setSocialCopySuccess(false), 2000);
        } catch (clipboardError) {
          console.warn("Iframe clipboard restriction, downloading instead...", clipboardError);
          // Seamless fallback: trigger direct instant download
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `occasion_social_post.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);

          setSocialCopySuccess(true);
          setTimeout(() => setSocialCopySuccess(false), 2000);
        }
      }, "image/png");

    } catch (err) {
      console.error("Social media render/copy failed:", err);
      setError("Er is een fout opgetreden bij het genereren van de social media publicatie.");
    } finally {
      setSocialCopyLoading(false);
    }
  };

  // Handle file input selection for batch mode
  const handleBatchUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      setLoading(true);
      setLoadingStep("Batch auto's analyseren & optimaliseren...");
      try {
        const newItems: BatchItem[] = [];
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const base64 = await fileToBase64(file);
          const optimized = await resizeImageIfNeeded(base64);
          newItems.push({
            id: `batch-${Date.now()}-${i}-${Math.random().toString(36).substring(2,5)}`,
            name: file.name,
            preview: optimized,
            status: "pending",
            progress: 0
          });
        }
        setBatchQueue(prev => [...prev, ...newItems]);
        setError("");
      } catch (err) {
        console.error(err);
        setError("Fout bij het laden van batch afbeeldingen.");
      } finally {
        setLoading(false);
        setLoadingStep("");
      }
    }
  };

  // Drag and Drop for batch upload files
  const handleDropBatch = async (e: React.DragEvent) => {
    e.preventDefault();
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      setLoading(true);
      setLoadingStep("Gezette batch auto's optimaliseren...");
      try {
        const newItems: BatchItem[] = [];
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (file.type.startsWith("image/")) {
            const base64 = await fileToBase64(file);
            const optimized = await resizeImageIfNeeded(base64);
            newItems.push({
              id: `batch-${Date.now()}-${i}-${Math.random().toString(36).substring(2,5)}`,
              name: file.name,
              preview: optimized,
              status: "pending",
              progress: 0
            });
          }
        }
        if (newItems.length > 0) {
          setBatchQueue(prev => [...prev, ...newItems]);
          setError("");
        }
      } catch (err) {
        console.error(err);
        setError("Fout bij het laden van de gesleepte batch bestanden.");
      } finally {
        setLoading(false);
        setLoadingStep("");
      }
    }
  };

  // Sequential batch runner
  const runBatchGeneration = async () => {
    if (batchQueue.length === 0) {
      setError("Voeg eerst occasion foto's toe aan de batch.");
      return;
    }

    const pendingItems = batchQueue.filter(item => item.status === "pending" || item.status === "failed");
    if (pendingItems.length === 0) {
      setError("Geen openstaande foto's in de batch queue.");
      return;
    }

    if (editMode === "showroom" && !backgroundImage) {
      setError("Upload eerst een showroom-achtergrond voor de actieve weergave.");
      return;
    }

    if (editMode === "plate-only" && !plateHolderImage) {
      setError("Upload eerst een kentekenplaathouder.");
      return;
    }

    if (generationRequiresAuth && !authAccessToken) {
      setError("Log eerst in met Google voordat u een batch start.");
      return;
    }

    if (generationRequiresAuth && !isKanAdmin) {
      setError("Deze Google-account heeft geen beheerderstoegang tot de Kan Automotive-fotogenerator.");
      return;
    }

    setIsProcessingBatch(true);
    setError("");

    const getBase64Data = async (urlOrBase64: string): Promise<string> => {
      if (urlOrBase64.startsWith("data:")) return urlOrBase64;
      try {
        const res = await fetch(urlOrBase64);
        const blob = await res.blob();
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.readAsDataURL(blob);
          reader.onloadend = () => resolve(reader.result as string);
        });
      } catch {
        return urlOrBase64;
      }
    };

    try {
      const batchId = crypto.randomUUID();
      const resolvedBg = editMode === "showroom" ? await getBase64Data(backgroundImage) : "";
      const resolvedPlate = await getBase64Data(plateHolderImage);

      // De geselecteerde auto's worden gelijktijdig verwerkt. Iedere kaart
      // behoudt een eigen voortgang en foutstatus.
      await Promise.all(pendingItems.map(async (itemToProcess, batchIndex) => {
        const actualIndex = batchQueue.findIndex(it => it.id === itemToProcess.id);
        if (actualIndex === -1) return;

        // Set status to processing and start visual progress simulation
        setBatchQueue(prev => prev.map((it) =>
          it.id === itemToProcess.id ? { ...it, status: "processing" as const, progress: 15, error: undefined } : it
        ));

        let currentProgress = 15;
        const progressInterval = setInterval(() => {
          if (currentProgress < 90) {
            currentProgress += Math.floor(Math.random() * 8) + 4;
            setBatchQueue(prev => prev.map((it) =>
              it.id === itemToProcess.id ? { ...it, progress: Math.min(90, currentProgress) } : it
            ));
          }
        }, 600);

        let generationJobId: string | null = null;
        try {
          if (usesPersistentGenerationApi) {
            if (!supabase || !user) throw new Error("Log opnieuw in om deze batch in Supabase op te slaan.");
            generationJobId = await createGenerationJob({
              client: supabase,
              userId: user.id,
              batchId,
              editMode,
              imageSize,
              occasionId: itemToProcess.occasionId,
              imageIndex: itemToProcess.imageIndex,
              sourceLabel: itemToProcess.name,
            });
          }
          const resolvedCar = await getBase64Data(itemToProcess.preview);

          const response = await fetch(generationEndpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(authAccessToken ? { Authorization: `Bearer ${authAccessToken}` } : {}),
            },
            body: JSON.stringify({
              carImage: resolvedCar,
              backgroundImage: resolvedBg,
              plateHolderImage: resolvedPlate,
              imageSize,
              aspectRatio: "16:9",
              editMode,
              customPrompt,
              ...(generationJobId ? { jobId: generationJobId } : {}),
            })
          });

          clearInterval(progressInterval);
          const data = await response.json();

          if (!response.ok || data.error) {
            throw new Error(data.error || "Fout tijdens de renderfase.");
          }
          if (usesPersistentGenerationApi && !data.persisted) {
            throw new Error("Het batchresultaat is niet bevestigd als opgeslagen in Supabase.");
          }

          // Complete item with success
          setBatchQueue(prev => prev.map((it) =>
            it.id === itemToProcess.id
              ? {
                  ...it,
                  status: "success" as const,
                  progress: 100,
                  resultImage: data.image,
                  generationJobId: generationJobId ?? undefined,
                  savedToKan: false,
                  saveError: undefined,
                }
              : it
          ));

          // Render active showroom view with the completed result
          setCarImage(itemToProcess.preview);
          setResultImage(data.image);
          setSuccess(true);

          // Update statistics
          setProcessedThisSession(prev => prev + 1);
          const costPerImage = getImagePriceUsd(imageSize);
          setCostThisSession(prev => parseFloat((prev + costPerImage).toFixed(4)));

        } catch (itemErr: any) {
          clearInterval(progressInterval);
          console.error(`Batch item failure at index ${batchIndex}:`, itemErr);
          if (generationJobId && supabase) {
            await markGenerationJobFailed(
              supabase,
              generationJobId,
              itemErr.message || "Onbekende batchfout",
            );
          }
          setBatchQueue(prev => prev.map((it) =>
            it.id === itemToProcess.id ? {
              ...it, 
              status: "failed" as const, 
              progress: 100, 
              error: itemErr.message || "Onbekende fout" 
            } : it
          ));
        }
      }));
      await refreshGenerationHistory();
    } catch (globalErr: any) {
      console.error("Batch queue processing exception:", globalErr);
      setError("Batchverwerking is onderbroken: " + globalErr.message);
    } finally {
      setIsProcessingBatch(false);
    }
  };

  const saveBatchResultsToKan = async () => {
    if (!authAccessToken || !isKanAdmin) {
      setKanBatchSaveMessage("Log opnieuw in met een Kan Automotive-beheerder voordat u de batch opslaat.");
      return;
    }
    const savableItems = batchQueue.filter((item) =>
      item.status === "success"
      && item.resultImage
      && item.occasionId
      && Number.isInteger(item.imageIndex)
      && !item.savedToKan
    );
    if (savableItems.length === 0) {
      setKanBatchSaveMessage("Er zijn geen nieuwe voltooide Kan-resultaten om op te slaan.");
      return;
    }

    setIsSavingBatchToKan(true);
    setKanBatchSaveMessage("");
    const saveItemToKan = async (item: BatchItem) => {
      try {
        const response = await fetch(`${kanAdminApiOrigin}/api/editor/save-image`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authAccessToken}`,
          },
          body: JSON.stringify({
            occasionId: item.occasionId,
            imageIndex: item.imageIndex,
            base64Image: item.resultImage,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.error) {
          throw new Error(data.error || "Opslaan in Kan Automotive is mislukt.");
        }
        setBatchQueue((current) => current.map((candidate) =>
          candidate.id === item.id
            ? { ...candidate, savedToKan: true, saveError: undefined }
            : candidate
        ));
        return { ok: true };
      } catch (saveError: unknown) {
        const message = saveError instanceof Error ? saveError.message : "Opslaan in Kan Automotive is mislukt.";
        setBatchQueue((current) => current.map((candidate) =>
          candidate.id === item.id
            ? { ...candidate, savedToKan: false, saveError: message }
            : candidate
        ));
        return { ok: false };
      }
    };

    // Verschillende occasions kunnen parallel worden opgeslagen. Foto's van
    // dezelfde occasion gaan bewust op volgorde, omdat iedere API-call dezelfde
    // images-array leest en bijwerkt.
    const groupedResults = await Promise.all(
      groupKanPhotoSaveItems(savableItems).map(async (occasionItems) => {
        const occasionResults = [];
        for (const item of occasionItems) {
          occasionResults.push(await saveItemToKan(item));
        }
        return occasionResults;
      }),
    );
    const results = groupedResults.flat();

    const savedCount = results.filter((result) => result.ok).length;
    const failedCount = results.length - savedCount;
    setKanBatchSaveMessage(
      failedCount === 0
        ? `${savedCount} occasionfoto's zijn in één batch opgeslagen in Kan Automotive.`
        : `${savedCount} opgeslagen, ${failedCount} mislukt. Probeer alleen de mislukte resultaten opnieuw.`,
    );
    setIsSavingBatchToKan(false);
  };

  // Slider Mouse Move calculation
  const handleSliderMove = (clientX: number) => {
    if (sliderContainerRef.current) {
      const rect = sliderContainerRef.current.getBoundingClientRect();
      const x = clientX - rect.left;
      const percentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
      setSliderPosition(percentage);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches[0]) {
      handleSliderMove(e.touches[0].clientX);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (e.buttons === 1) { // Left mouse button held down
      handleSliderMove(e.clientX);
    }
  };

  const handleDownload = () => {
    if (!resultImage) return;
    const link = document.createElement("a");
    link.href = resultImage;
    link.download = `${editMode === "plate-only" ? "occasion_kentekenplaathouder" : "occasion_showroom"}_${imageSize}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSaveToKanOccasion = async () => {
    if (!occasionPhotoContext || !resultImage) return;
    if (!authAccessToken || !isKanAdmin) {
      setKanOccasionSaveMessage("Uw sessie heeft geen beheerderstoegang. Log opnieuw in met een Kan Automotive-adminaccount.");
      return;
    }

    setIsSavingToKanOccasion(true);
    setKanOccasionSaveMessage("");
    try {
      const response = await fetch(`${kanAdminApiOrigin}/api/editor/save-image`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authAccessToken}`,
        },
        body: JSON.stringify({
          occasionId: occasionPhotoContext.occasionId,
          imageIndex: occasionPhotoContext.imageIndex,
          base64Image: resultImage,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.error) {
        throw new Error(data.error || "Opslaan in de Kan Automotive-occasion mislukte.");
      }
      setKanOccasionSaveMessage("Foto opgeslagen. De geselecteerde occasionfoto is in Kan Automotive vervangen.");
    } catch (saveError: unknown) {
      setKanOccasionSaveMessage(saveError instanceof Error ? saveError.message : "Opslaan in de Kan Automotive-occasion mislukte.");
    } finally {
      setIsSavingToKanOccasion(false);
    }
  };

  const handleCopyCode = (text: string, type: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(type);
    setTimeout(() => setCopiedText(""), 2000);
  };

  // Calculate prices
  const unitPrice = getImagePriceUsd(imageSize);
  const estimatedMonthlyCost = parseFloat((monthlyVehicles * unitPrice).toFixed(2));
  const manualStudioCost = monthlyVehicles * 15; // Configurable indicative manual-editing estimate in USD.
  const monthlySavings = manualStudioCost - estimatedMonthlyCost;

  // Code snippets for bulk API documentation
  const curlCode = `curl -X POST "${apiOrigin}${generationEndpoint}" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer <session-jwt>" \\
  -d '{
    "carImage": "data:image/jpeg;base64,...(base64 van uw occasion)...",
    "backgroundImage": "data:image/jpeg;base64,...(optionele showroom achtergrond)...",
    "plateHolderImage": "data:image/jpeg;base64,...(vereist voor plate-only)",
    "editMode": "plate-only",
    "imageSize": "${imageSize}"
  }'`;

  const nodeCode = `const fetchShowroomCar = async () => {
  const response = await fetch('${generationEndpoint}', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer <session-jwt>'
    },
    body: JSON.stringify({
      carImage: 'data:image/jpeg;base64,iVBOR...',
      backgroundImage: 'data:image/jpeg;base64,f3xS...',
      plateHolderImage: 'data:image/jpeg;base64,9sDa...',
      editMode: 'plate-only',
      imageSize: '${imageSize}'
    })
  });
  
  const data = await response.json();
  if (data.success) {
    console.log("Bewerkte foto opgeslagen:", data.image);
  }
};`;

  const pythonCode = `import requests
import json

payload = {
    "carImage": "data:image/jpeg;base64,/9j/4AAQSk...",
    "backgroundImage": "data:image/jpeg;base64,mG6e2...",
    "plateHolderImage": "data:image/jpeg;base64,oK89L...",
    "editMode": "plate-only",
    "imageSize": "${imageSize}"
}

response = requests.post(
    "${apiOrigin || 'http://localhost:3000'}${generationEndpoint}",
    json=payload,
    headers={"Authorization": "Bearer <session-jwt>"}
)

data = response.json()
if response.status_code == 200 and data.get("success"):
    print("Succesvol gegenereerd!")
    # Sla de afbeelding op
    # data["image"] bevat de bewerkte base64 string
`;

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <div className="text-center text-white space-y-4">
          <RefreshCw className="w-9 h-9 mx-auto animate-spin text-blue-400" />
          <p className="text-sm font-semibold">Beveiligde Studio-sessie controleren...</p>
        </div>
      </div>
    );
  }

  if (!hasSupabaseConfig || !supabase) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-rose-400/30 bg-white p-8 text-center shadow-2xl space-y-4">
          <ShieldAlert className="w-11 h-11 mx-auto text-rose-600" />
          <h1 className="text-xl font-bold text-slate-900">Studio-configuratie ontbreekt</h1>
          <p className="text-sm leading-relaxed text-slate-600">
            De beveiligde Google-koppeling is niet in deze productieversie opgenomen. Neem contact op met de beheerder.
          </p>
        </div>
      </div>
    );
  }

  if (!user || !isGoogleAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xl space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-600 text-white flex items-center justify-center">
            <Car className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900">Smart Car Studio</h1>
            <p className="text-sm leading-relaxed text-slate-600">
              Dit subdomein is alleen toegankelijk voor geauthenticeerde Kan Automotive-beheerders.
            </p>
          </div>
          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
          )}
          <button
            type="button"
            onClick={() => void handleGoogleLogin()}
            disabled={isLoggingIn}
            className="w-full rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {isLoggingIn ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
            Inloggen met Google
          </button>
        </div>
      </div>
    );
  }

  if (!isKanAdmin) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-2xl space-y-4">
          <ShieldAlert className="w-11 h-11 mx-auto text-rose-600" />
          <h1 className="text-xl font-bold text-slate-900">Geen beheerderstoegang</h1>
          <p className="text-sm leading-relaxed text-slate-600">
            Deze Google-account is wel ingelogd, maar is niet als Kan Automotive-beheerder geautoriseerd.
          </p>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            Afmelden
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col font-sans selection:bg-blue-600 selection:text-white bg-slate-50 text-slate-900">
      
      {/* Sleek Top Banner */}
      <div className="bg-blue-50 border-b border-blue-100 py-2.5 px-4 text-center text-xs md:text-sm text-blue-800 flex items-center justify-center gap-2">
        <Sparkles className="w-4 h-4 text-blue-600 animate-pulse" />
        <span>Showroom-optimalisatiedienst van <strong>Slimme Automatisering</strong> aangedreven door <strong>Gemini 3.1 Flash Image</strong></span>
      </div>

      {/* Header */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-40 px-4 lg:px-8 py-4 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-sm">
              <Car className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 font-display">
                Smart Cardealer Studio
              </h1>
              <p className="text-[10px] font-bold text-blue-600 border border-blue-100 bg-blue-50 px-2.5 py-0.5 rounded-full w-max mt-0.5">
                Dienst van SlimmeAutomatisering.nl
              </p>
            </div>
          </div>
          
          <div id="header-status-toolbar" className="flex flex-wrap items-center gap-3 text-xs justify-center md:justify-end">
            {/* Google Translate dropdown selection widget - Smaller & Cleaner */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 pl-3 pr-2 py-1 rounded-full shadow-inner text-[11px] h-8 shrink-0">
              <div className="flex items-center gap-1 text-slate-500 font-semibold uppercase tracking-wider text-[9px]">
                <Languages className="w-3.5 h-3.5 text-slate-400" />
                <span className="hidden sm:inline">Taal</span>
              </div>
              <div id="google_translate_element" className="google-translate-dropdown inline-block" />
            </div>

            {/* Combined API & Connection Bubble - Styled to Match Translate Bubble */}
            <div className="flex items-center bg-slate-50 border border-slate-200 pl-3 pr-1.5 py-1 rounded-full shadow-inner text-[11px] h-8 shrink-0 gap-2.5">
              {/* Studio API status */}
              <span className="flex items-center gap-1.5 border-r border-slate-200 pr-2.5 shrink-0" aria-live="polite">
                <span className={`w-2 h-2 rounded-full ${imageApiConfigured ? "bg-emerald-500 animate-pulse" : imageApiConfigured === null ? "bg-slate-400" : "bg-amber-500"}`}></span>
                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">
                  {imageApiConfigured ? "Studio API Actief" : imageApiConfigured === null ? "Studio API Controleren" : "Gemini Configureren"}
                </span>
              </span>

              {/* User & API Scopes Connection Status */}
              {user ? (
                <div className="flex items-center gap-2">
                  <div className="flex flex-col items-end leading-none">
                    <span className="font-semibold text-slate-800 text-[10px] truncate max-w-[90px]">
                      {user.user_metadata?.full_name || user.email || "Google"}
                    </span>
                  </div>
                  {!isKanAdmin ? (
                    <span className="text-[9px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full border border-rose-200">
                      Geen beheerderstoegang
                    </span>
                  ) : token && workspaceScopesGranted ? (
                    <span className="text-[9px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                      Drive &amp; Gmail Actief
                    </span>
                  ) : (
                    <button
                      onClick={() => void handleGoogleLogin(true)}
                      className="text-[9px] font-bold bg-amber-500 hover:bg-amber-600 text-white px-2 py-0.5 rounded-full transition-colors cursor-pointer"
                    >
                      Machtig Drive &amp; Gmail
                    </button>
                  )}
                  <button 
                    onClick={handleSignOut} 
                    title="Afmelden"
                    className="w-5 h-5 rounded-full bg-white hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-450 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
                  >
                    <LogOut className="w-2.5 h-2.5" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => void handleGoogleLogin()}
                  disabled={isLoggingIn}
                  className="flex items-center gap-1.5 text-[10px] font-bold text-blue-600 hover:text-blue-500 transition-colors cursor-pointer shrink-0"
                >
                  {isLoggingIn ? (
                    <RefreshCw className="w-3 h-3 animate-spin text-blue-500" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" />
                  )}
                  <span>Connect Google Account</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 lg:p-8 space-y-8">
        
        {/* Introductie Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm relative overflow-hidden">
          <div className="absolute right-0 top-0 w-80 h-80 bg-blue-500/5 rounded-full filter blur-3xl pointer-events-none" />
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-lg font-bold text-slate-900 font-display">SlimmeAutomatisering.nl - Smart Cardealer Studio</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Zet uw occasions eenvoudig in uw eigen luxe showroom en voorzie ze automatisch van een kentekenplaathouder. 
              Deze professionele fotobewerkingsdienst van <strong>Slimme Automatisering</strong> helpt autobedrijven om online presentaties direct te optimaliseren. Sla bestanden op in Google Drive en stuur direct e-mail notificaties via Gmail.
            </p>
          </div>
          <div className="flex flex-col gap-2 min-w-[200px]">
            <a href="#api-integration" className="text-xs text-blue-600 hover:text-blue-700 transition-colors flex items-center justify-center md:justify-start gap-1.5 px-4 py-2.5 bg-blue-50 hover:bg-blue-100/70 border border-blue-150 rounded-lg font-semibold">
              <FileCode className="w-3.5 h-3.5" />
              Bekijk Geautomatiseerde API
            </a>
          </div>
        </div>

        {(occasionPhotoLoading || occasionPhotoContext) && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            {occasionPhotoLoading
              ? "Occasionfoto uit Kan Automotive laden..."
              : `U bewerkt foto ${occasionPhotoContext!.imageIndex + 1} van ${occasionPhotoContext!.label}. Na controle kunt u het resultaat direct terug opslaan in de occasion.`}
          </div>
        )}

        {/* Dashboard Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Linker Paneel: Configuratie (5 cols) */}
          <section className="lg:col-span-5 space-y-6">
            
            {/* STAP 1: Occasion */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-blue-50 text-xs flex items-center justify-center text-blue-600 border border-blue-100 font-bold">1</span>
                  Occasion Foto (Auto)
                </h3>
                <span className="text-[10px] uppercase font-bold tracking-wider text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100">Vereist</span>
              </div>

              {/* Pill Tabs for Single vs Batch Mode */}
              <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg text-center text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setBatchMode(false)}
                  className={`py-1.5 rounded-md transition-all ${!batchMode ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
                >
                  Enkele Foto
                </button>
                <button
                  type="button"
                  onClick={() => setBatchMode(true)}
                  className={`py-1.5 rounded-md transition-all flex items-center justify-center gap-1.5 ${batchMode ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Batch ({batchQueue.length})
                </button>
              </div>

              {/* Upload & Google Picker Control */}
              <div className="space-y-3">
                {batchMode ? (
                  /* BATCH MODE UPLOADER */
                  <div className="space-y-4">
                    <div 
                      onDragOver={handleDragOver}
                      onDrop={handleDropBatch}
                      onClick={() => batchInputRef.current?.click()}
                      className="border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all border-slate-200 bg-slate-50 hover:bg-slate-100/50 text-slate-500"
                    >
                      <input 
                        type="file" 
                        ref={batchInputRef} 
                        onChange={handleBatchUpload} 
                        accept="image/*" 
                        multiple
                        className="hidden" 
                      />
                      
                      <div className="py-1">
                        <Upload className="w-8 h-8 mx-auto mb-1.5 text-slate-400 group-hover:text-blue-600" />
                        <p className="text-xs text-slate-600 font-semibold">Selecteer meerdere auto&apos;s</p>
                        <p className="text-[10px] text-slate-400">klik of sleep meerdere foto&apos;s hierheen</p>
                      </div>
                    </div>

                    {batchQueue.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex justify-between items-center text-xs">
                          <span className="font-bold text-slate-700">Batch Wachtrij</span>
                          <button
                            type="button"
                            onClick={() => setBatchQueue([])}
                            className="text-rose-600 hover:text-rose-700 flex items-center gap-1 font-semibold"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Wis alle
                          </button>
                        </div>

                        <div className="max-h-60 overflow-y-auto space-y-2.5 pr-1">
                          {batchQueue.map((item) => (
                            <div 
                              key={item.id}
                              onClick={() => {
                                if (item.status === "success" && item.resultImage) {
                                  setCarImage(item.preview);
                                  setResultImage(item.resultImage);
                                  setSuccess(true);
                                  if (item.occasionId && Number.isInteger(item.imageIndex)) {
                                    setOccasionPhotoContext({
                                      occasionId: item.occasionId,
                                      imageIndex: item.imageIndex!,
                                      label: item.name.replace(/ · foto \d+$/, ""),
                                    });
                                  } else {
                                    setOccasionPhotoContext(null);
                                  }
                                }
                              }}
                              className={`p-2.5 rounded-lg border text-xs transition-all relative ${
                                item.status === "success" ? "border-emerald-100 bg-emerald-50/10 cursor-pointer hover:bg-emerald-50/30" : 
                                item.status === "processing" ? "border-blue-100 bg-blue-50/10" :
                                item.status === "failed" ? "border-rose-100 bg-rose-50/10" :
                                "border-slate-100 bg-slate-50/40"
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <img 
                                  src={item.preview} 
                                  alt="preview" 
                                  className="w-10 h-10 object-cover rounded border border-slate-200"
                                />
                                <div className="flex-1 min-w-0">
                                  <p className="font-semibold text-slate-700 truncate">{item.name}</p>
                                  <div className="flex justify-between items-center text-[10px] text-slate-400 mt-0.5">
                                    <span>
                                      {item.status === "pending" && "Wacht op verwerking..."}
                                      {item.status === "processing" && "Bezig met optimaliseren..."}
                                      {item.status === "success" && (
                                        item.savedToKan
                                          ? "Opgeslagen in Kan Automotive"
                                          : "Voltooid (klik om te bekijken)"
                                      )}
                                      {item.status === "failed" && "Mislukt"}
                                    </span>
                                    <span className="font-bold text-slate-600">{item.progress}%</span>
                                  </div>
                                </div>
                                <div className="shrink-0">
                                  {item.status === "pending" && <div className="w-2 h-2 rounded-full bg-slate-300" />}
                                  {item.status === "processing" && <RefreshCw className="w-3.5 h-3.5 text-blue-600 animate-spin" />}
                                  {item.status === "success" && <Check className="w-3.5 h-3.5 text-emerald-600 font-bold" />}
                                  {item.status === "failed" && <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />}
                                </div>
                              </div>

                              {/* Individual Progress Bar */}
                              <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden mt-2">
                                <div 
                                  className={`h-full transition-all duration-300 ${
                                    item.status === "success" ? "bg-emerald-500" :
                                    item.status === "processing" ? "bg-blue-500" :
                                    item.status === "failed" ? "bg-rose-500" :
                                    "bg-slate-300"
                                  }`}
                                  style={{ width: `${item.progress}%` }}
                                />
                              </div>

                              {(item.error || item.saveError) && (
                                <p className="text-[9px] text-rose-600 font-medium mt-1 pl-1">
                                  {item.error || item.saveError}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>

                        {/* Run Batch trigger */}
                        {batchQueue.some(item => item.status === "pending" || item.status === "failed") && (
                          <button
                            type="button"
                            onClick={runBatchGeneration}
                            disabled={isProcessingBatch}
                            className="w-full py-2.5 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-50"
                          >
                            {isProcessingBatch ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <Play className="w-4 h-4 fill-white" />
                            )}
                            {isProcessingBatch
                              ? "Batch Bezig..."
                              : editMode === "plate-only" ? "Start Plaathouder Batch" : "Start Batch Verwerking"}
                          </button>
                        )}

                        {batchQueue.some((item) =>
                          item.status === "success"
                          && item.resultImage
                          && item.occasionId
                          && !item.savedToKan
                        ) && (
                          <button
                            type="button"
                            onClick={saveBatchResultsToKan}
                            disabled={isSavingBatchToKan || !isKanAdmin}
                            className="w-full py-2.5 px-4 bg-violet-600 hover:bg-violet-500 disabled:bg-slate-300 disabled:text-slate-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 shadow-md transition-all"
                          >
                            {isSavingBatchToKan ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <Check className="w-4 h-4" />
                            )}
                            {isSavingBatchToKan
                              ? "Batchresultaten opslaan..."
                              : `${batchQueue.filter((item) =>
                                  item.status === "success"
                                  && item.resultImage
                                  && item.occasionId
                                  && !item.savedToKan
                                ).length} resultaten als batch opslaan in Kan`}
                          </button>
                        )}

                        {kanBatchSaveMessage && (
                          <p className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-[10px] font-medium text-violet-800">
                            {kanBatchSaveMessage}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  /* SINGLE MODE UPLOADER */
                  <>
                    <div 
                      onDragOver={handleDragOver}
                      onDrop={handleDropCar}
                      onClick={() => carInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all relative ${
                        carImage
                          ? "border-emerald-500 bg-emerald-50/10 text-emerald-800"
                          : "border-slate-200 bg-slate-50 hover:bg-slate-100/50 text-slate-500"
                      }`}
                    >
                      <input 
                        type="file" 
                        ref={carInputRef} 
                        onChange={handleCarUpload} 
                        accept="image/*" 
                        className="hidden" 
                      />
                      
                      {carImage ? (
                        <div className="space-y-2">
                          <div className="aspect-[4/3] max-w-[200px] mx-auto rounded-lg overflow-hidden border border-emerald-200 shadow-sm relative">
                            <img 
                              src={carImage} 
                              alt="Geselecteerde occasion" 
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <p className="text-xs font-semibold text-emerald-600 flex items-center justify-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Occasion geladen!
                          </p>
                          <p className="text-[9px] text-slate-400">Klik of sleep hier om een nieuwe te selecteren</p>
                        </div>
                      ) : (
                        <div className="py-2">
                          <Upload className="w-10 h-10 mx-auto mb-2 text-slate-400 group-hover:text-blue-600 transition-colors" />
                          <p className="text-xs text-slate-600 font-semibold">Klik om een foto te selecteren</p>
                          <p className="text-[10px] text-slate-400 mt-1">of sleep de foto direct in dit vlak</p>
                        </div>
                      )}
                    </div>

                    {/* Google Picker Trigger Button */}
                    <button
                      type="button"
                      onClick={handleOpenGooglePicker}
                      className={`w-full py-2.5 px-4 rounded-lg text-xs font-bold border flex items-center justify-center gap-2 transition-all ${
                        token 
                          ? "bg-white border-blue-200 text-blue-600 hover:bg-blue-50/50 shadow-sm" 
                          : "bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed"
                      }`}
                    >
                      <Folder className="w-4 h-4 text-slate-400 shrink-0" />
                      Kies uit Google Drive (Google Picker)
                      {!token && <span className="text-[9px] font-normal text-slate-400 italic">(Eerst Google inloggen)</span>}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* STAP 2: Bewerkingsmodus */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-blue-50 text-xs flex items-center justify-center text-blue-600 border border-blue-100 font-bold">2</span>
                  Bewerkingsmodus
                </h3>
                <span className="text-[10px] uppercase font-semibold tracking-wider text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full">Kies één</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  aria-pressed={editMode === "showroom"}
                  onClick={() => setEditMode("showroom")}
                  className={`text-left rounded-lg border p-4 transition-all ${
                    editMode === "showroom"
                      ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600"
                      : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <Layers className="w-4 h-4 text-blue-600" />
                    Showroom + plaathouder
                  </span>
                  <span className="block mt-1.5 text-[11px] leading-relaxed text-slate-500">
                    Vervangt de achtergrond door uw showroom en kan ook een plaathouder plaatsen.
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={editMode === "plate-only"}
                  onClick={() => setEditMode("plate-only")}
                  className={`text-left rounded-lg border p-4 transition-all ${
                    editMode === "plate-only"
                      ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600"
                      : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <Car className="w-4 h-4 text-blue-600" />
                    Alleen kentekenplaathouder
                  </span>
                  <span className="block mt-1.5 text-[11px] leading-relaxed text-slate-500">
                    Behoudt de originele occasionfoto en wijzigt alleen de kentekenplaathouder.
                  </span>
                </button>
              </div>
              <p className="text-[10px] leading-relaxed text-slate-500">
                In Alleen kentekenplaathouder is geen showroomachtergrond nodig. De AI-instructie verbiedt wijzigingen aan de achtergrond, uitsnede, auto en overige foto-elementen.
              </p>
            </div>

            {/* STAP 3: Luxe Showroom Achtergrond */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 shadow-sm">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-blue-50 text-xs flex items-center justify-center text-blue-600 border border-blue-100 font-bold">3</span>
                  Luxe Showroom Achtergrond
                </h3>
                <span className={`text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border ${
                  editMode === "showroom"
                    ? "text-blue-700 bg-blue-50 border-blue-100"
                    : "text-slate-500 bg-slate-100 border-slate-200"
                }`}>
                  {editMode === "showroom" ? "Vereist" : "Niet nodig"}
                </span>
              </div>

              {editMode === "showroom" ? (
                <>
                  {/* Upload control with mapping checkboxes */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/60 space-y-3.5">
                <p className="text-xs font-semibold text-slate-700">1. Selecteer de gewenste showroom-weergave(s):</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pb-1">
                  <label className="flex items-center gap-2 text-xs text-slate-650 cursor-pointer hover:text-slate-900 select-none">
                    <input 
                      type="checkbox" 
                      checked={applyToFrontaal} 
                      onChange={(e) => setApplyToFrontaal(e.target.checked)}
                      className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 border-slate-300"
                    />
                    Showroom Frontaal
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-650 cursor-pointer hover:text-slate-900 select-none">
                    <input 
                      type="checkbox" 
                      checked={applyToLinkerhoek} 
                      onChange={(e) => setApplyToLinkerhoek(e.target.checked)}
                      className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 border-slate-300"
                    />
                    Showroom Linkerhoek
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-650 cursor-pointer hover:text-slate-900 select-none">
                    <input 
                      type="checkbox" 
                      checked={applyToRechterhoek} 
                      onChange={(e) => setApplyToRechterhoek(e.target.checked)}
                      className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 border-slate-300"
                    />
                    Showroom Rechterhoek
                  </label>
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => bgInputRef.current?.click()}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm cursor-pointer"
                  >
                    <input 
                      type="file" 
                      ref={bgInputRef} 
                      onChange={handleBgUpload} 
                      accept="image/*" 
                      className="hidden" 
                    />
                    <Upload className="w-4 h-4 text-white" />
                    Upload showroom-achtergrond
                  </button>
                </div>
                <p className="text-[10px] text-slate-400 leading-normal">
                  * U kunt één bestand uploaden naar meerdere weergaven tegelijk door hierboven meerdere weergaven aan te vinken.
                </p>
              </div>

              {/* Status slots list */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">2. Huidige weergaven (klik om de actieve weergave te kiezen):</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "showroom_front", name: "Showroom Frontaal", img: frontBg },
                    { id: "showroom_left", name: "Showroom Linkerhoek", img: leftBg },
                    { id: "showroom_right", name: "Showroom Rechterhoek", img: rightBg }
                  ].map((slot) => {
                    const isActive = selectedBgPreset === slot.id;
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => setSelectedBgPreset(slot.id)}
                        className={`text-left p-2 rounded-xl border transition-all flex flex-col justify-between min-h-[110px] relative cursor-pointer ${
                          isActive 
                            ? "border-blue-600 bg-blue-50/40 shadow-sm ring-1 ring-blue-600" 
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <span className="text-[10px] font-bold text-slate-850 block mb-1.5 leading-tight">{slot.name}</span>
                        <div className="aspect-[16/9] w-full rounded bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden relative">
                          {slot.img ? (
                            <img src={slot.img} alt={slot.name} className="w-full h-full object-cover" />
                          ) : (
                            <div className="p-1.5 text-center text-[9px] text-slate-400 font-medium leading-tight select-none font-sans">
                              upload uw showroom‑achtergrond
                            </div>
                          )}
                        </div>
                        {slot.img ? (
                          <span className="text-[8px] text-emerald-600 font-bold mt-1.5 block">✔ Geladen</span>
                        ) : (
                          <span className="text-[8px] text-slate-400 mt-1.5 block">Leeg</span>
                        )}
                        {isActive && (
                          <span className="absolute top-1 right-1.5 text-[8px] font-bold text-blue-600 bg-blue-50 px-1 rounded border border-blue-200">Actief</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
                </>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-500">
                  Deze stap wordt overgeslagen. In de modus Alleen kentekenplaathouder wordt geen showroomachtergrond verstuurd of toegepast.
                </div>
              )}
            </div>

            {/* STAP 4: Kentekenplaathouder */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-blue-50 text-xs flex items-center justify-center text-blue-600 border border-blue-100 font-bold">4</span>
                  Kentekenplaathouder
                </h3>
                <span className={`text-[10px] uppercase font-semibold tracking-wider px-2.5 py-0.5 rounded-full ${
                  editMode === "plate-only" ? "text-blue-700 bg-blue-50" : "text-slate-500 bg-slate-100"
                }`}>
                  {editMode === "plate-only" ? "Vereist" : "Optioneel"}
                </span>
              </div>

              {/* Single active plaathouder visualizer & control */}
              <div className="space-y-4">
                <div className="aspect-[4/1] rounded-lg overflow-hidden bg-slate-100 border-2 border-dashed border-slate-200 p-2 flex flex-col justify-center items-center shadow-inner relative group">
                  {plateHolderImage ? (
                    <>
                    <img
                      src={plateHolderImage}
                      alt="Vaste Kan Automotive kentekenplaathouder"
                      className="max-h-full object-contain relative z-10"
                    />
                    {plateHolderImage === KAN_AUTOMOTIVE_DEFAULT_PLATE_HOLDER && (
                      <span className="absolute right-2 top-2 z-20 rounded-full border border-blue-200 bg-blue-50 px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-blue-700">
                        Kan Automotive standaard
                      </span>
                    )}
                    </>
                  ) : (
                    <div className="relative z-10 text-center text-slate-500 p-2 select-none">
                      <span className="text-xs font-semibold block text-slate-500 font-sans">
                        Upload uw kentekenplaathouderafbeelding
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => plateInputRef.current?.click()}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold transition-colors shadow-sm cursor-pointer"
                  >
                    <input 
                      type="file" 
                      ref={plateInputRef} 
                      onChange={handlePlateUpload} 
                      accept="image/*" 
                      className="hidden" 
                    />
                    <Upload className="w-4 h-4 text-slate-400" />
                    Andere kentekenplaathouder kiezen
                  </button>
                  {plateHolderImage !== KAN_AUTOMOTIVE_DEFAULT_PLATE_HOLDER && (
                    <button
                      type="button"
                      onClick={() => setPlateHolderImage(KAN_AUTOMOTIVE_DEFAULT_PLATE_HOLDER)}
                      className="px-3 py-2.5 border border-blue-200 hover:bg-blue-50 text-blue-700 rounded-lg text-xs font-semibold transition-colors shadow-sm cursor-pointer"
                    >
                      Herstel standaard
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-slate-400 leading-relaxed">
                  * De vaste Kan Automotive-kentekenplaathouder is vooraf geselecteerd en wordt standaard op elke generatie toegepast. Een tijdelijke afwijking kan altijd worden teruggezet naar de standaard.
                </p>
              </div>
            </div>

            {/* GEAVANCEERDE INSTELLINGEN */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 pb-2 border-b border-slate-100">
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                Systeemeisen &amp; Resolutie
              </h4>

              {/* Image Size Selection (1K, 2K, 4K) as explicitly requested */}
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs text-slate-700 font-semibold">Resolutie:</label>
                  <span className="text-[10px] font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">{imageSize} HD-modus</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {["1K", "2K", "4K"].map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setImageSize(size)}
                      className={`py-2 rounded-lg text-xs font-bold border transition-all ${
                        imageSize === size
                          ? "bg-blue-600 border-blue-600 text-white shadow-sm"
                          : "bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Prompt Constraints */}
              <div className="space-y-1.5">
                <label className="text-xs text-slate-700 font-semibold block">Extra details/prompts (Optioneel):</label>
                <textarea
                  value={customPrompt}
                  onChange={(e) => setCustomPrompt(e.target.value)}
                  placeholder="Bijv. 'Maak de auto reflectie matiger', of 'Vloer met glans'..."
                  className="w-full min-h-[60px] bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-colors"
                />
              </div>
            </div>

            {/* GENERATE ACTION BUTTON */}
            <button
              onClick={runGeneration}
              disabled={loading || !carImage}
              className={`w-full py-4 px-6 rounded-xl font-bold tracking-wide text-sm flex items-center justify-center gap-2.5 shadow-sm transition-all ${
                loading || !carImage
                  ? "bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed"
                  : "bg-blue-600 hover:bg-blue-500 text-white hover:shadow-lg hover:shadow-blue-600/10 cursor-pointer transform hover:-translate-y-0.5"
              }`}
            >
              {loading ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : (
                <Sparkles className="w-5 h-5 text-white fill-white" />
              )}
              {loading
                ? editMode === "plate-only" ? "Kentekenplaathouder toepassen..." : "AI Showroom Renderen..."
                : editMode === "plate-only" ? "Genereer Kentekenplaathouder" : "Genereer Showroom Foto"}
            </button>

          </section>

          {/* Rechter Paneel: Resultaten & Vergelijking (7 cols) */}
          <section className="lg:col-span-7 lg:sticky lg:top-[115px] lg:self-start space-y-6">
            
            <div className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6 space-y-6 shadow-sm relative min-h-[500px] flex flex-col justify-between">
              
              {/* Header result card */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-850 flex items-center gap-2">
                    <Eye className="w-4 h-4 text-blue-600" />
                    Interactieve Studio Preview
                  </h3>
                  <p className="text-xs text-slate-500">Directe visualisatie van de geoptimaliseerde showroom foto</p>
                </div>

                {/* Compare View Selector */}
                {resultImage && (
                  <div className="flex rounded-lg bg-slate-50 p-1 border border-slate-200 text-[11px] font-semibold shadow-inner">
                    <button
                      onClick={() => setViewMode("side")}
                      className={`px-3 py-1.5 rounded-md transition-all ${
                        viewMode === "side" ? "bg-white text-blue-600 shadow-sm border border-slate-100" : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Naast Elkaar
                    </button>
                    <button
                      onClick={() => setViewMode("slider")}
                      className={`px-3 py-1.5 rounded-md transition-all ${
                        viewMode === "slider" ? "bg-white text-blue-600 shadow-sm border border-slate-100" : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Slider
                    </button>
                  </div>
                )}
              </div>

              {/* Central Area: Image, Loading, or Empty Placeholder */}
              <div className="flex-1 flex items-center justify-center py-4">
                
                {loading ? (
                  /* Animated premium loading state with sub-step description */
                  <div className="text-center p-8 max-w-sm space-y-6">
                    <div className="relative w-20 h-20 mx-auto">
                      <div className="absolute inset-0 rounded-full border-4 border-slate-100"></div>
                      <div className="absolute inset-0 rounded-full border-4 border-blue-600 border-t-transparent animate-spin"></div>
                      <Car className="absolute inset-0 m-auto w-8 h-8 text-blue-600 animate-pulse" />
                    </div>
                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-slate-800">AI-Studio Verwerkt...</h4>
                      <p className="text-xs text-slate-700 font-semibold min-h-[32px] bg-slate-50 p-2.5 rounded border border-slate-150">
                        {loadingStep}
                      </p>
                    </div>
                    <p className="text-[10px] text-slate-400 leading-relaxed">
                      {editMode === "plate-only"
                        ? "De AI lokaliseert de kentekenplaat en plaatst alleen de nieuwe plaathouder. De originele achtergrond en de overige foto-elementen blijven behouden."
                        : "De neurale netwerken splitsen de achtergrond, blenden de showroom en monteren de plaat. De verwerkingstijd varieert per invoer en API-belasting."}
                    </p>
                  </div>

                ) : error ? (
                  /* Red Error Screen */
                  <div className="text-center p-8 max-w-md bg-rose-50 border border-rose-100 rounded-xl space-y-4 w-full">
                    <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                      <Info className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-rose-900 font-display">Generatie Mislukt</h4>
                      <p className="text-xs text-rose-700 leading-relaxed">
                        {error}
                      </p>
                    </div>
                    <div className="text-[10px] text-slate-500 bg-slate-50 p-2.5 rounded font-mono border border-slate-200">
                      Let op: Voor bulk CRM-integraties of onbeperkt gebruik is een productie <code className="text-blue-600 font-bold">GEMINI_API_KEY</code> met een gekoppelde betaalrekening (billing) vereist.
                    </div>
                    <button
                      onClick={runGeneration}
                      className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-xs font-semibold rounded-lg text-white transition-colors"
                    >
                      Probeer Opnieuw
                    </button>
                  </div>

                ) : resultImage ? (
                  /* Success Image Display */
                  <div className="w-full h-full flex flex-col justify-center items-center">
                    
                    {viewMode === "side" ? (
                      /* Side by Side Mode */
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-semibold uppercase text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
                            Originele Occasion
                          </span>
                          <div className="aspect-[16/9] bg-slate-100 rounded-xl overflow-hidden border border-slate-200 relative shadow-inner">
                            <img 
                              src={carImage} 
                              alt="Originele occasion" 
                              className="w-full h-full object-cover"
                            />
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <span className="text-[10px] uppercase text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100 font-bold flex items-center gap-1 w-max">
                            <Sparkles className="w-3 h-3 text-blue-600 fill-blue-600" />
                            Studio Showroom Resultaat
                          </span>
                          <div className="aspect-[16/9] bg-slate-100 rounded-xl overflow-hidden border border-blue-200 relative shadow-md group">
                            <img 
                              src={resultImage} 
                              alt="Gegenereerde car showroom" 
                              className="w-full h-full object-cover"
                            />
                          </div>
                        </div>
                      </div>

                    ) : (
                      /* Slider Mode */
                      <div className="w-full max-w-2xl">
                        <div 
                          ref={sliderContainerRef}
                          onMouseMove={handleMouseMove}
                          onTouchMove={handleTouchMove}
                          className="aspect-[16/9] w-full rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 relative cursor-ew-resize select-none shadow-md"
                        >
                          {/* After Image */}
                          <img 
                            src={resultImage} 
                            alt="Result" 
                            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                          />

                          {/* Before Image */}
                          <img 
                            src={carImage} 
                            alt="Original" 
                            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                            style={{ clipPath: `inset(0 ${100 - sliderPosition}% 0 0)` }}
                          />

                          {/* Divider Bar */}
                          <div 
                            className="absolute inset-y-0 w-1 bg-blue-600 shadow-xl"
                            style={{ left: `${sliderPosition}%` }}
                          >
                            <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-blue-600 text-white border-2 border-white flex items-center justify-center shadow-lg text-xs font-bold">
                              ↔
                            </div>
                          </div>

                          {/* Badges overlay */}
                          <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-sm border border-slate-200 px-2.5 py-1 rounded-md text-[10px] font-bold text-slate-700 shadow-sm">
                            Origineel (Links)
                          </div>
                          <div className="absolute bottom-3 right-3 bg-blue-600 text-white px-2.5 py-1 rounded-md text-[10px] font-bold shadow-sm">
                            Showroom (Rechts)
                          </div>
                        </div>
                        <p className="text-center text-[10px] text-slate-400 mt-2">
                          Beweeg of sleep de slider over de afbeelding om de verschillen te ontdekken.
                        </p>
                      </div>
                    )}

                  </div>

                ) : (
                  /* Initial state / No generation done yet */
                  <div className="text-center p-8 max-w-sm space-y-4">
                    <div className="w-16 h-16 rounded-full bg-slate-50 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto shadow-inner">
                      <ImageIcon className="w-8 h-8" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-slate-800">Geen afbeelding gegenereerd</h4>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Upload uw eigen occasion foto aan de linkerkant en klik op <strong>&quot;Genereer Showroom Foto&quot;</strong> om te starten.
                      </p>
                    </div>
                  </div>
                )}

              </div>

              {/* Actions beneath result: Download, Google Drive integration */}
              {resultImage && (
                <div className="space-y-4 pt-4 border-t border-slate-100">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      onClick={handleDownload}
                      className="flex-1 py-3 px-5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-2 transition-all shadow-md hover:-translate-y-0.5"
                    >
                      <Download className="w-4 h-4" />
                      Download HD ({imageSize})
                    </button>

                    {occasionPhotoContext && (
                      <button
                        onClick={handleSaveToKanOccasion}
                        disabled={isSavingToKanOccasion || !isKanAdmin}
                        className="flex-1 py-3 px-5 bg-violet-600 hover:bg-violet-500 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-2 transition-all shadow-md"
                      >
                        {isSavingToKanOccasion ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                        Opslaan in Kan occasion
                      </button>
                    )}

                    <button
                      onClick={handleSaveToDrive}
                      disabled={isSavingToDrive || !token}
                      className={`flex-1 py-3 px-5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all border ${
                        token 
                          ? "bg-emerald-50 hover:bg-emerald-100/70 border-emerald-200 text-emerald-800 shadow-sm"
                          : "bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed"
                      }`}
                    >
                      {isSavingToDrive ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Folder className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      Sla op in Drive
                    </button>

                    <button
                      onClick={handleSocialCopy}
                      disabled={socialCopyLoading}
                      className={`flex-1 py-3 px-5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all border ${
                        socialCopySuccess
                          ? "bg-emerald-600 border-emerald-600 text-white shadow-md"
                          : "bg-slate-900 hover:bg-slate-800 border-slate-950 text-white shadow-sm hover:-translate-y-0.5"
                      }`}
                    >
                      {socialCopyLoading ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : socialCopySuccess ? (
                        <Check className="w-4 h-4 text-white font-bold" />
                      ) : (
                        <Share2 className="w-4 h-4 text-slate-300 shrink-0" />
                      )}
                      {socialCopySuccess ? "Gekopieerd!" : "Sociale Media (Kopieer)"}
                    </button>
                  </div>

                  {/* Drive Save Status info / link */}
                  {kanOccasionSaveMessage && (
                    <p className={`text-[11px] font-semibold p-2 rounded border ${kanOccasionSaveMessage.startsWith("Foto opgeslagen") ? "text-emerald-700 bg-emerald-50 border-emerald-100" : "text-rose-600 bg-rose-50 border-rose-100"}`}>
                      {kanOccasionSaveMessage}
                    </p>
                  )}
                  {driveSaveError && (
                    <p className="text-[11px] text-rose-600 font-semibold bg-rose-50 p-2 rounded border border-rose-100">
                      {driveSaveError}
                    </p>
                  )}
                  {driveFileUrl && (
                    <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-lg flex items-center justify-between gap-3 animate-fade-in">
                      <div className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-600 font-bold shrink-0" />
                        <span className="text-[11px] font-semibold text-emerald-800">
                          Succesvol opgeslagen in map &quot;Smart Cardealer Studio Showroom&quot;!
                        </span>
                      </div>
                      <a 
                        href={driveFileUrl} 
                        target="_blank" 
                        rel="noreferrer" 
                        className="text-[10px] font-bold text-white bg-emerald-600 hover:bg-emerald-500 px-3 py-1 rounded flex items-center gap-1 shrink-0"
                      >
                        Bekijk in Drive <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}

                  {/* GMAIL JOB NOTIFICATION SECTION */}
                  <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/50 space-y-3">
                    <h4 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                      <Mail className="w-4 h-4 text-blue-600" />
                      Stuur notificatie via Gmail
                    </h4>
                    
                    {!token ? (
                      <p className="text-[10px] text-slate-400 leading-relaxed italic">
                        * Log eerst in met uw Google-account (rechtsboven) om directe notificaties via Gmail te verzenden.
                      </p>
                    ) : (
                      <form onSubmit={handleSendGmail} className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Ontvanger</label>
                            <input 
                              type="email" 
                              value={recipientEmail}
                              onChange={(e) => setRecipientEmail(e.target.value)}
                              placeholder="collega@bedrijf.nl"
                              className="w-full bg-white border border-slate-200 rounded p-1.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                              required
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Onderwerp</label>
                            <input 
                              type="text" 
                              value={emailSubject}
                              onChange={(e) => setEmailSubject(e.target.value)}
                              placeholder="Bewerking showroom gereed..."
                              className="w-full bg-white border border-slate-200 rounded p-1.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">E-mail Bericht (HTML ondersteund)</label>
                          <textarea 
                            value={emailMessage}
                            onChange={(e) => setEmailMessage(e.target.value)}
                            rows={3}
                            className="w-full bg-white border border-slate-200 rounded p-1.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                          />
                        </div>

                        {emailError && (
                          <p className="text-[10px] text-rose-600 font-medium">
                            {emailError}
                          </p>
                        )}

                        <div className="flex justify-between items-center">
                          {emailSent ? (
                            <span className="text-[10px] font-bold text-emerald-600 flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" /> Notificatie verzonden via Gmail!
                            </span>
                          ) : (
                            <span />
                          )}
                          
                          <button
                            type="submit"
                            disabled={isSendingEmail}
                            className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] px-4 py-2 rounded transition-colors flex items-center gap-1"
                          >
                            {isSendingEmail ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <Mail className="w-3 h-3" />
                            )}
                            Verzend E-mail
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                </div>
              )}

            </div>

            {/* HISTORIE SECTION (New requirement) */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 md:p-6 space-y-4 shadow-sm">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-blue-600 shrink-0" />
                  Herstelbare Supabase-historie
                </h3>
                <button
                  type="button"
                  onClick={() => void refreshGenerationHistory()}
                  disabled={historyLoading}
                  className="text-[10px] text-blue-600 hover:text-blue-700 disabled:text-slate-400 font-bold flex items-center gap-1 transition-all"
                >
                  <RefreshCw className={`w-3 h-3 ${historyLoading ? "animate-spin" : ""}`} /> Vernieuwen
                </button>
              </div>

              {historyLoading && historyList.length === 0 ? (
                <div className="text-center py-6 text-slate-400 text-xs">
                  <RefreshCw className="w-7 h-7 mx-auto mb-2 animate-spin" />
                  Opgeslagen resultaten laden...
                </div>
              ) : historyList.length === 0 ? (
                <div className="text-center py-6 text-slate-400 text-xs">
                  <ImageIcon className="w-8 h-8 mx-auto mb-2 opacity-40 text-slate-400" />
                  Nog geen generaties veilig in Supabase opgeslagen.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {historyList.map((item, index) => (
                    <div 
                      key={item.id}
                      onClick={() => {
                        if (!item.result) return;
                        setResultImage(item.result);
                        setSuccess(true);
                      }}
                      className={`group space-y-1.5 p-1 rounded-lg border border-slate-150 transition-all text-center relative overflow-hidden ${
                        item.result ? "cursor-pointer hover:border-blue-500 hover:bg-blue-50/10" : "cursor-default"
                      }`}
                    >
                      <div className="aspect-[16/9] w-full rounded-md overflow-hidden relative border border-slate-100 bg-slate-50">
                        {item.result ? (
                          <>
                            <img
                              src={item.result}
                              alt={`Opgeslagen generatie #${index + 1}`}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <span className="text-[9px] text-white font-bold tracking-wide uppercase px-2 py-0.5 bg-blue-600 rounded">
                                Bekijken
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="h-full flex items-center justify-center px-2 text-[9px] font-bold uppercase text-slate-500">
                            {item.status === "processing" ? "Wordt verwerkt" : "Mislukt"}
                          </div>
                        )}
                      </div>
                      <p className="text-[10px] font-bold text-slate-650 truncate">
                        {item.sourceLabel || `Generatie #${historyList.length - index}`}
                      </p>
                      <p className="text-[8px] text-slate-400">
                        {new Date(item.timestamp).toLocaleString([], { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </section>

        </div>

        {/* API, KOSTEN & USAGE DASHBOARD (New requirement) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 md:p-8 space-y-6 shadow-sm relative overflow-hidden">
          <div className="absolute right-0 top-0 w-80 h-80 bg-blue-500/5 rounded-full filter blur-3xl pointer-events-none" />
          
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shadow-sm">
                  <Calculator className="w-4 h-4" />
                </div>
                <h3 className="text-lg font-bold text-slate-850 font-display">Dashboard &amp; Kostencalculator</h3>
              </div>
              <p className="text-sm text-slate-500">
                Inzicht in uw session-gebruik en kostenbesparingen voor uw autobedrijf.
              </p>
            </div>

            <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-xs text-blue-800 flex items-center gap-2.5 max-w-sm">
              <Info className="w-4 h-4 shrink-0 text-blue-600" />
              <div>
                <strong>Actuele API-prijzen:</strong> Gemini 3.1 Flash Image heeft geen gratis beeldgeneratietier. Voor productie zijn billing en voldoende quota vereist.
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* Linkerkolom: Actief Sessie & Productie Eisen (5 cols) */}
            <div className="lg:col-span-5 space-y-6">
              
              {/* Actief Sessie Dashboard */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col justify-between space-y-4">
                <div>
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Actief Sessie Verbruik</h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-white p-4 rounded-xl border border-slate-200/80 text-center shadow-inner space-y-1">
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Bewerkt</p>
                      <p className="text-3xl font-extrabold text-slate-900 font-mono">{processedThisSession}</p>
                      <p className="text-[9px] text-slate-400 font-medium">voertuigen</p>
                    </div>

                    <div className="bg-white p-4 rounded-xl border border-slate-200/80 text-center shadow-inner space-y-1">
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Sessie Kosten</p>
                      <p className="text-3xl font-extrabold text-blue-600 font-mono">${costThisSession.toFixed(3)}</p>
                      <p className="text-[9px] text-slate-400 font-medium">US dollar (USD)</p>
                    </div>
                  </div>
                </div>
                <p className="text-[10px] text-slate-400 leading-normal italic">
                  * Sessiestatistieken worden gereset wanneer u deze pagina vernieuwt.
                </p>
              </div>

              {/* Productie Eisen & Facturering Card */}
              <div className="bg-blue-50/20 border border-blue-150 rounded-2xl p-6 shadow-sm flex flex-col justify-between space-y-4">
                <div>
                  <h5 className="text-xs font-bold text-blue-900 flex items-center gap-1.5 uppercase tracking-wider mb-3">
                    <ShieldAlert className="w-4 h-4 text-blue-600" />
                    Productie Eisen &amp; Facturering
                  </h5>
                  <p className="text-xs text-blue-800 leading-relaxed">
                    Voor actieve bulk-koppelingen via uw CRM, bulk-uploader, of voorraadbeheer, dient u een 
                    <strong> API-sleutel gekoppeld aan een Google Cloud project met actieve billing (facturering)</strong> te gebruiken. 
                    Dit biedt de benodigde productiequota; verwerkingssnelheid blijft afhankelijk van Google en de aanvraag.
                  </p>
                </div>
                <div className="text-[9px] font-bold text-blue-600 bg-blue-100/50 border border-blue-200 px-2.5 py-1.5 rounded-lg w-max leading-none">
                  Billing en quota vereist
                </div>
              </div>

            </div>

            {/* Kostencalculator Interactive Panel (7 cols) */}
            <div className="lg:col-span-7 bg-slate-50 rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col justify-between space-y-4">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-amber-500" />
                Interactieve Maandelijkse Kosten Simulator
              </h4>

              <div className="space-y-4">
                {/* Monthly Volume Slider */}
                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-slate-600">Aantal occasions per maand:</span>
                    <span className="font-mono text-blue-600 font-bold bg-white px-2 py-0.5 rounded border border-slate-200">{monthlyVehicles} auto&apos;s</span>
                  </div>
                  <input 
                    type="range" 
                    min="10" 
                    max="1000" 
                    step="10"
                    value={monthlyVehicles} 
                    onChange={(e) => setMonthlyVehicles(parseInt(e.target.value))}
                    className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                    <span>10 occasions</span>
                    <span>500 occasions</span>
                    <span>1.000 occasions</span>
                  </div>
                </div>

                {/* Grid comparing price tiers */}
                <div className="grid grid-cols-3 gap-2 border-t border-slate-200/60 pt-4">
                  <div className="text-center p-2 rounded-lg bg-white border border-slate-150 space-y-0.5">
                    <span className="text-[9px] font-bold text-slate-400 uppercase">1K Modus</span>
                    <p className="text-xs font-bold text-slate-800">$0.067 / auto</p>
                  </div>
                  <div className="text-center p-2 rounded-lg bg-white border border-slate-150 space-y-0.5">
                    <span className="text-[9px] font-bold text-slate-400 uppercase">2K Modus</span>
                    <p className="text-xs font-bold text-slate-800">$0.101 / auto</p>
                  </div>
                  <div className="text-center p-2 rounded-lg bg-white border border-slate-150 space-y-0.5 animate-pulse">
                    <span className="text-[9px] font-bold text-blue-600 uppercase">4K Modus</span>
                    <p className="text-xs font-bold text-blue-700">$0.151 / auto</p>
                  </div>
                </div>

                {/* Final calculations summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-200/60 pt-4 text-xs">
                  <div className="space-y-1">
                    <p className="text-slate-500 font-medium">Geschatte Studio Kosten:</p>
                    <p className="text-2xl font-extrabold text-slate-800 font-mono">
                      ${estimatedMonthlyCost} <span className="text-[11px] font-normal text-slate-400">USD / maand</span>
                    </p>
                    <p className="text-[10px] text-slate-400 italic">Berekend op {imageSize} HD-modus</p>
                  </div>

                  <div className="bg-emerald-50 border border-emerald-150 rounded-xl p-3 flex flex-col justify-center space-y-1">
                    <p className="text-emerald-800 font-bold text-[10px] uppercase tracking-wider">Uw Besparing per Maand</p>
                    <p className="text-2xl font-black text-emerald-600 font-mono">
                      ${monthlySavings.toFixed(2)}
                    </p>
                    <p className="text-[9px] text-emerald-700 font-medium">indicatief t.o.v. handmatige bewerking ($15/auto)</p>
                  </div>
                </div>

              </div>
            </div>

          </div>
        </section>

        {/* AUTOMATION & API TAB SECTION */}
        <section id="api-integration" className="bg-white border border-slate-200 rounded-2xl p-5 md:p-8 space-y-6 shadow-sm relative overflow-hidden">
          <div className="absolute right-0 top-0 w-80 h-80 bg-blue-500/5 rounded-full filter blur-3xl pointer-events-none" />
          
          <div className="space-y-2 border-b border-slate-100 pb-5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shadow-sm">
                <FileCode className="w-4 h-4" />
              </div>
              <h3 className="text-lg font-bold text-slate-850 font-display">Geautomatiseerde Bulk API Workflow</h3>
            </div>
            <p className="text-sm text-slate-500 leading-relaxed">
              Het handmatig uploaden van foto&apos;s is ideaal voor incidentele occasions, maar voor grotere autobedrijven kan dit proces 
              <strong> 100% geautomatiseerd worden</strong>. U kunt ons API-endpoint rechtstreeks aanroepen vanuit uw CRM, bulk-uploader, 
              of voorraadbeheersysteem.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* API Features & Specs */}
            <div className="lg:col-span-5 space-y-5 text-sm text-slate-600">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Hoe werkt de integratie?</h4>
              
              <div className="space-y-4">
                <div className="flex gap-3">
                  <div className="w-5 h-5 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-[11px] font-bold border border-blue-100 shrink-0 mt-0.5">
                    1
                  </div>
                  <div>
                    <h5 className="font-bold text-slate-800 text-xs">Bulk Aanvragen</h5>
                    <p className="text-xs text-slate-500 mt-1">Stuur de originele voertuigfoto als base64 string naar onze beveiligde API route.</p>
                  </div>
                </div>

                <div className="flex gap-3">
                  <div className="w-5 h-5 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-[11px] font-bold border border-blue-100 shrink-0 mt-0.5">
                    2
                  </div>
                  <div>
                    <h5 className="font-bold text-slate-800 text-xs">Vaste Sjablonen</h5>
                    <p className="text-xs text-slate-500 mt-1">De API bewaart uw merkidentiteit (showroom-achtergrond en kentekenplaat ontwerp) en past deze direct toe op elke foto.</p>
                  </div>
                </div>

                <div className="flex gap-3">
                  <div className="w-5 h-5 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-[11px] font-bold border border-blue-100 shrink-0 mt-0.5">
                    3
                  </div>
                  <div>
                    <h5 className="font-bold text-slate-800 text-xs">Direct Resultaat</h5>
                    <p className="text-xs text-slate-500 mt-1">U ontvangt binnen enkele seconden een geoptimaliseerde showroom foto terug, klaar om op te slaan in uw database of direct te publiceren.</p>
                  </div>
                </div>
              </div>

              {/* Specs Panel */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 shadow-inner">
                <div className="flex justify-between text-xs border-b border-slate-200/60 pb-2">
                  <span className="text-slate-500">Method &amp; Endpoint</span>
                  <span className="font-mono text-emerald-600 font-bold">POST {generationEndpoint}</span>
                </div>
                <div className="flex justify-between text-xs border-b border-slate-200/60 pb-2">
                  <span className="text-slate-500">Content-Type</span>
                  <span className="font-mono text-slate-700">application/json</span>
                </div>
                <div className="flex justify-between text-xs pb-1">
                  <span className="text-slate-500">Gemiddelde Snelheid</span>
                  <span className="font-mono text-blue-600 font-bold">Variabel per aanvraag</span>
                </div>
              </div>
            </div>

            {/* Code Playground */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex justify-between items-center bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold shadow-inner">
                <div className="flex gap-1">
                  {(["curl", "node", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setApiTab(tab)}
                      className={`px-3 py-1.5 rounded-md uppercase tracking-wider text-[10px] transition-all ${
                        apiTab === tab ? "bg-white text-blue-600 shadow-sm border border-slate-150" : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {tab === "curl" ? "cURL" : tab === "node" ? "NodeJS" : "Python"}
                    </button>
                  ))}
                </div>
                
                <button
                  onClick={() => handleCopyCode(
                    apiTab === "curl" ? curlCode : apiTab === "node" ? nodeCode : pythonCode,
                    apiTab
                  )}
                  className="px-2.5 py-1 text-slate-500 hover:text-slate-800 flex items-center gap-1 hover:bg-slate-200 rounded transition-all text-[11px]"
                >
                  {copiedText === apiTab ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 font-bold" />
                      Gekopieerd
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Kopieer Code
                    </>
                  )}
                </button>
              </div>

              {/* Code output display window */}
              <div className="bg-slate-900 rounded-xl p-4 border border-slate-950 overflow-x-auto relative shadow-inner">
                <pre className="text-xs text-slate-100 font-mono leading-relaxed select-text whitespace-pre">
                  {apiTab === "curl" && curlCode}
                  {apiTab === "node" && nodeCode}
                  {apiTab === "python" && pythonCode}
                </pre>
              </div>
              <p className="text-[10px] text-slate-400 flex items-center gap-1">
                <Info className="w-3.5 h-3.5" />
                Vervang de base64 strings door de werkelijke binaire of base64 data van uw occasion bestanden.
              </p>
            </div>

          </div>

        </section>

      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-8 px-4 text-center text-xs text-slate-500 space-y-2 mt-auto">
        <p className="font-semibold text-slate-700 text-sm">
          Powered by Slimme Automatisering &amp; SmartOS
        </p>
        <p className="text-[10px] text-slate-400">
          Smart Cardealer Studio © {new Date().getFullYear()} - Een professionele dienst van SlimmeAutomatisering.nl
        </p>
      </footer>

    </div>
  );
}
