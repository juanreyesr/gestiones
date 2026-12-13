"use client";

import type { Session } from "@supabase/supabase-js";
import {
  BarChart3,
  BookOpenCheck,
  Brain,
  Building2,
  HandHeart,
  CalendarClock,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Church,
  ClipboardCheck,
  ClipboardList,
  Download,
  ExternalLink,
  Globe,
  Target,
  GraduationCap,
  HeartPulse,
  Home,
  KeyRound,
  ListChecks,
  LockKeyhole,
  LogOut,
  Mail,
  NotebookPen,
  PencilLine,
  Plus,
  Presentation,
  Printer,
  Radio,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  UserRoundCog,
  Users,
  X,
} from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AREAS,
  CRITERIOS,
  ENTREVISTA_PREGUNTAS,
  FORTALEZAS_OPCIONES,
  SCORE_LABELS,
  TRIMESTRES,
  type CursoRow,
  type DocenteRow,
  type Trimestre,
} from "@/data/evaluacion";
import {
  aggregateEntrevistaPreguntas,
  currentTrimestre,
  entrevistaDestacadas as pickEntrevistaDestacadas,
  entrevistaMejorar as pickEntrevistaMejorar,
  type EvaluacionRow,
  summarizeEntrevistas,
  summarizeImprovementAreas,
  upsertEvaluacion,
} from "@/lib/evaluacion-helpers";
import { buildCorreoDocente } from "@/lib/email-draft";
import { fetchConfigCodigos, guardarClinicaCodigo, guardarKioscoCodigo } from "@/lib/kiosco-config";
import { exportReporteToPdf } from "@/lib/pdf";
import { exportRespaldoToExcel } from "@/lib/respaldo-excel";
import { contarAlertasSeguimientos, fetchReuniones } from "@/lib/reuniones";
import { horarioCorto } from "@/lib/supervision";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { ClinicaLock } from "./clinica-lock";
import { ClinicaView } from "./clinica/clinica-view";
import { CodigoKioscoModal } from "./codigo-kiosco-modal";
import { ConsultasView } from "./consultas-view";
import { ControlCursosView } from "./control-cursos-view";
import { ControlDocentesView } from "./control-docentes-view";
import { CumpleanosDocentesAlerta } from "./cumpleanos-docentes-alerta";
import { ControlRevisionView } from "./control-revision-view";
import { CursosView } from "./cursos/cursos-view";
import { EmailDraftModal } from "./email-draft-modal";
import { EncuestasView } from "./encuestas/encuestas-view";
import { EntrevistaKiosk } from "./entrevista-kiosk";
import { IglesiaView } from "./iglesia/iglesia-view";
import { CasView } from "./cas/cas-view";
import { TestsAdminView } from "./tests-admin/tests-admin-view";
import { EditorPagina } from "./sitio/editor-pagina";
import { PendientesView } from "./pendientes/pendientes-view";
import { InformeDocenteView } from "./informe-docente-view";
import { PresentacionView } from "./presentacion-view";
import { RecursosView } from "./recursos/recursos-view";
import type { ReporteData } from "./reporte-printable";
import { ReunionesView } from "./reuniones-view";
import { CalendarioAcademicoView } from "./coordinacion/calendario-academico-view";
import { SupervisionView, type IniciarSupervision } from "./supervision-view";
import { ConfirmDialog } from "./confirm-dialog";
import { TelegramModal } from "./telegram-modal";
import { useBloquearAtras } from "@/lib/use-bloquear-atras";
import { ConfirmarPortada, pedirSalidaPortada } from "./confirmar-portada";
import { URL_LEADS_UPANA } from "@/lib/leads-upana";
import { CampoFecha } from "@/components/campo-fecha";

const ALLOWED_EMAIL = "lic.juanreyesr@gmail.com";

type Scores = Record<number, number>;
type AreaId = (typeof AREAS)[number]["id"];
type Entrevistas = Record<1 | 2, Record<number, number>>;
type CoordinacionView =
  | "resumen"
  | "nueva"
  | "informe"
  | "control"
  | "presentacion"
  | "reuniones"
  | "docentes"
  | "encuestas"
  | "supervision"
  | "revision"
  | "calendario";

const areaIcons: Record<AreaId, React.ComponentType<{ className?: string }>> = {
  iglesia: Church,
  clinica: HeartPulse,
  coordinacion: GraduationCap,
  cursos: BookOpenCheck,
  cas: HandHeart,
  tests: Brain,
  caeduc: Building2,
  recursos: Radio,
  pendientes: ListChecks,
};

const STEP_LABELS = ["Datos generales", "Observacion de clase", "Entrevistas", "Fortalezas", "Resumen"];

const TRIMESTRE_LABELS: Record<Trimestre, string> = {
  1: "Primer trimestre",
  2: "Segundo trimestre",
  3: "Tercer trimestre",
};

const initialScores = () =>
  CRITERIOS.reduce<Scores>((acc, categoria) => {
    categoria.items.forEach((item) => {
      acc[item.id] = 0;
    });
    return acc;
  }, {});

const localDateValue = () => {
  const now = new Date();
  const offsetDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return offsetDate.toISOString().slice(0, 10);
};

const scoreTone = (score: number) => {
  if (score >= 90) return "Excelente";
  if (score >= 75) return "Solido";
  if (score >= 60) return "En mejora";
  return "Prioritario";
};

type RawCurso = {
  id: string;
  nombre: string;
  horario: string | null;
  grupo: string | null;
  edificio: string | null;
  anio: number;
  trimestre: Trimestre;
};

type RawDocente = {
  id: string;
  nombre: string;
  correo: string | null;
  femenino: boolean;
  gestionesjj_cursos: RawCurso[] | null;
};

export function GestionesApp() {
  const [activeArea, setActiveArea] = useState<AreaId | null>(null);
  const [editorPaginaOpen, setEditorPaginaOpen] = useState(false);
  const [coordinacionView, setCoordinacionView] = useState<CoordinacionView>("resumen");
  const [alertasSeguimientos, setAlertasSeguimientos] = useState(0);
  const [respaldoDescargando, setRespaldoDescargando] = useState(false);
  const [respaldoMensaje, setRespaldoMensaje] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState(ALLOWED_EMAIL);
  const [password, setPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [docentes, setDocentes] = useState<DocenteRow[]>([]);
  const [docentesLoading, setDocentesLoading] = useState(false);
  const [docentesError, setDocentesError] = useState("");
  const [selectedDocenteId, setSelectedDocenteId] = useState<string | null>(null);
  const [selectedCursoId, setSelectedCursoId] = useState<string | null>(null);

  const [addDocenteOpen, setAddDocenteOpen] = useState(false);
  const [newDocenteNombre, setNewDocenteNombre] = useState("");
  const [newDocenteCorreo, setNewDocenteCorreo] = useState("");
  const [newDocenteFemenino, setNewDocenteFemenino] = useState(false);

  const [addCursoOpen, setAddCursoOpen] = useState(false);
  const [newCursoNombre, setNewCursoNombre] = useState("");
  const [newCursoHorario, setNewCursoHorario] = useState("");
  const [newCursoGrupo, setNewCursoGrupo] = useState("");
  const [newCursoEdificio, setNewCursoEdificio] = useState("");
  const [newCursoTrimestre, setNewCursoTrimestre] = useState<Trimestre>(1);

  const [step, setStep] = useState(0);
  const [anio, setAnio] = useState(() => new Date().getFullYear());
  const [trimestre, setTrimestre] = useState<Trimestre>(() => currentTrimestre());
  const [fecha, setFecha] = useState(localDateValue);
  const [scores, setScores] = useState<Scores>(() => initialScores());
  const [observaciones, setObservaciones] = useState("");
  const [entrevistas, setEntrevistas] = useState<Entrevistas>({ 1: {}, 2: {} });
  const [fortalezas, setFortalezas] = useState<string[]>([]);
  const [fortalezaOtro, setFortalezaOtro] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [entrevistaKiosco, setEntrevistaKiosco] = useState<1 | 2 | null>(null);
  const evaluacionIdRef = useRef<string | null>(null);
  const pendingSaveRef = useRef<Promise<{ error: string | null }> | null>(null);
  const kioscoCodigoIdRef = useRef<string | null>(null);
  const [kioscoCodigo, setKioscoCodigo] = useState("1234");
  const [cambiarCodigoOpen, setCambiarCodigoOpen] = useState(false);
  const [telegramOpen, setTelegramOpen] = useState(false);
  const [savingCodigo, setSavingCodigo] = useState(false);
  const [codigoError, setCodigoError] = useState("");
  const [clinicaCodigo, setClinicaCodigo] = useState<string | null>(null);
  const [clinicaDesbloqueada, setClinicaDesbloqueada] = useState(false);
  const [cambiarCodigoClinicaOpen, setCambiarCodigoClinicaOpen] = useState(false);
  const [savingCodigoClinica, setSavingCodigoClinica] = useState(false);
  const [codigoClinicaError, setCodigoClinicaError] = useState("");

  const docente = docentes.find((item) => item.id === selectedDocenteId);
  const curso = docente?.cursos.find((item) => item.id === selectedCursoId);
  const totalItems = Object.values(scores).length;
  const completed = Object.values(scores).filter(Boolean).length;
  const observacionCompleta = totalItems > 0 && completed === totalItems;
  const total = Object.values(scores).reduce((sum, value) => sum + value, 0);
  const max = totalItems * 5;
  const pct = max ? Math.round((total / max) * 100) : 0;

  const fetchDocentes = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setDocentesLoading(true);
    setDocentesError("");
    const { data, error } = await supabase
      .from("gestionesjj_docentes")
      .select("id,nombre,correo,femenino,gestionesjj_cursos(id,nombre,horario,grupo,edificio,anio,trimestre)")
      .eq("activo", true)
      .order("nombre");

    if (error) {
      setDocentesError(error.message);
      setDocentesLoading(false);
      return;
    }

    const rows: DocenteRow[] = ((data ?? []) as unknown as RawDocente[]).map((row) => ({
      id: row.id,
      nombre: row.nombre,
      correo: row.correo,
      femenino: row.femenino,
      cursos: (row.gestionesjj_cursos ?? []).slice().sort((a, b) => a.nombre.localeCompare(b.nombre)) as CursoRow[],
    }));

    setDocentes(rows);
    setDocentesLoading(false);
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user.email?.toLowerCase() === ALLOWED_EMAIL) {
        setSession(data.session);
      }
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (newSession && newSession.user.email?.toLowerCase() !== ALLOWED_EMAIL) {
        supabase.auth.signOut();
        setSession(null);
        return;
      }
      setSession(newSession);
    });

    return () => subscription.subscription.unsubscribe();
  }, []);

  const loadConfigCodigos = useCallback(async () => {
    const { id, kioscoCodigo: kiosco, clinicaCodigo: clinica, error } = await fetchConfigCodigos();
    if (!error) {
      kioscoCodigoIdRef.current = id;
      setKioscoCodigo(kiosco);
      setClinicaCodigo(clinica);
    }
  }, []);

  useEffect(() => {
    if (session) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs docentes with Supabase whenever the session changes
      fetchDocentes();
      loadConfigCodigos();
    }
  }, [session, fetchDocentes, loadConfigCodigos]);

  const refreshAlertasSeguimientos = useCallback(async () => {
    const { data, error } = await fetchReuniones();
    if (error) return;
    setAlertasSeguimientos(contarAlertasSeguimientos(data, localDateValue()));
  }, []);

  // Contador de tareas vencidas o por vencer esta semana en la pestana de
  // reuniones: se refresca al iniciar sesion y en cada cambio de pestana.
  useEffect(() => {
    if (!session) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- refresco del contador de alertas
    refreshAlertasSeguimientos();
  }, [session, coordinacionView, refreshAlertasSeguimientos]);

  const handleDescargarRespaldo = async () => {
    if (respaldoDescargando) return;
    setRespaldoDescargando(true);
    setRespaldoMensaje("");
    const { error, omitidas } = await exportRespaldoToExcel();
    setRespaldoDescargando(false);
    if (error) {
      setRespaldoMensaje(error);
      return;
    }
    setRespaldoMensaje(
      omitidas.length ? `Respaldo descargado (sin ${omitidas.join(", ")}).` : "Respaldo descargado.",
    );
  };

  const handleLogin = async () => {
    setAuthMessage("");
    const supabase = getSupabaseClient();

    if (!supabase) {
      setAuthMessage("Faltan las variables de Supabase. La interfaz queda lista para conectarse.");
      return;
    }

    setAuthLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setAuthMessage(error.message);
      setAuthLoading(false);
      return;
    }

    if (data.session?.user.email?.toLowerCase() !== ALLOWED_EMAIL) {
      await supabase.auth.signOut();
      setSession(null);
      setAuthMessage("Acceso restringido a la cuenta autorizada.");
      setAuthLoading(false);
      return;
    }

    setSession(data.session);
    setAuthMessage("Sesión iniciada correctamente.");
    setAuthLoading(false);
  };

  const handleLogout = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setAuthMessage("");
  };

  const handleCreateDocente = async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !newDocenteNombre.trim()) return;

    const { data, error } = await supabase
      .from("gestionesjj_docentes")
      .insert({
        nombre: newDocenteNombre.trim(),
        correo: newDocenteCorreo.trim() || null,
        femenino: newDocenteFemenino,
      })
      .select("id")
      .single();

    if (error) {
      setDocentesError(error.message);
      return;
    }

    setNewDocenteNombre("");
    setNewDocenteCorreo("");
    setNewDocenteFemenino(false);
    setAddDocenteOpen(false);
    setSelectedDocenteId(data.id);
    setSelectedCursoId(null);
    await fetchDocentes();
  };

  const handleCreateCurso = async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !docente || !newCursoNombre.trim()) return;

    const { data, error } = await supabase
      .from("gestionesjj_cursos")
      .insert({
        docente_id: docente.id,
        nombre: newCursoNombre.trim(),
        horario: newCursoHorario.trim() || null,
        grupo: newCursoGrupo.trim() || null,
        edificio: newCursoEdificio.trim() || null,
        anio,
        trimestre: newCursoTrimestre,
      })
      .select("id")
      .single();

    if (error) {
      setDocentesError(error.message);
      return;
    }

    setNewCursoNombre("");
    setNewCursoHorario("");
    setNewCursoGrupo("");
    setNewCursoEdificio("");
    setNewCursoTrimestre(1);
    setAddCursoOpen(false);
    setSelectedCursoId(data.id);
    await fetchDocentes();
  };

  const categoryAnalytics = useMemo(
    () =>
      CRITERIOS.map((categoria) => {
        const subtotal = categoria.items.reduce((sum, item) => sum + (scores[item.id] || 0), 0);
        const percent = Math.round((subtotal / (categoria.items.length * 5)) * 100);
        return { ...categoria, percent };
      }),
    [scores],
  );

  const improvementAreas = useMemo(
    () =>
      CRITERIOS.flatMap((categoria) =>
        categoria.items
          .filter((item) => (scores[item.id] || 0) > 0 && scores[item.id] < 4)
          .map((item) => ({ categoria: categoria.categoria, texto: item.texto, valor: scores[item.id] })),
      ).slice(0, 5),
    [scores],
  );

  const entrevistaStats = useMemo(() => {
    const porEstudiante = ([1, 2] as const).map((n) => {
      const respuestas = entrevistas[n];
      const valores = Object.values(respuestas);
      const promedio = valores.length ? Math.round((valores.reduce((a, b) => a + b, 0) / valores.length / 4) * 100) : 0;
      return { estudiante: n, promedio, respondidas: valores.length };
    });
    const totalRespondidas = porEstudiante.reduce((sum, item) => sum + item.respondidas, 0);
    const general = totalRespondidas
      ? Math.round(porEstudiante.reduce((sum, item) => sum + item.promedio * item.respondidas, 0) / totalRespondidas)
      : 0;
    return { porEstudiante, general };
  }, [entrevistas]);

  const entrevistaPreguntas = useMemo(
    () =>
      ENTREVISTA_PREGUNTAS.map((pregunta) => {
        const valores = ([1, 2] as const)
          .map((n) => entrevistas[n][pregunta.id])
          .filter((valor): valor is number => valor !== undefined);
        const promedio = valores.length ? Math.round((valores.reduce((a, b) => a + b, 0) / valores.length / 4) * 100) : null;
        return { ...pregunta, promedio, respondidas: valores.length };
      }).filter((item) => item.respondidas > 0),
    [entrevistas],
  );

  const entrevistaDestacadas = useMemo(
    () =>
      entrevistaPreguntas
        .filter((item) => (item.promedio ?? 0) >= 75)
        .sort((a, b) => (b.promedio ?? 0) - (a.promedio ?? 0))
        .slice(0, 2),
    [entrevistaPreguntas],
  );

  const entrevistaMejorar = useMemo(
    () =>
      entrevistaPreguntas
        .filter((item) => (item.promedio ?? 0) < 75)
        .sort((a, b) => (a.promedio ?? 0) - (b.promedio ?? 0))
        .slice(0, 2),
    [entrevistaPreguntas],
  );

  const fortalezasFinal = useMemo(
    () => (fortalezaOtro.trim() ? [...fortalezas, fortalezaOtro.trim()] : fortalezas),
    [fortalezas, fortalezaOtro],
  );

  const reportData: ReporteData | null = useMemo(() => {
    if (!docente || !curso) return null;
    return {
      docenteNombre: docente.nombre,
      cursoNombre: curso.nombre,
      anio,
      trimestre,
      fecha,
      pct,
      total,
      max,
      categoryAnalytics,
      entrevistaStats,
      fortalezas: fortalezasFinal,
      improvementAreas,
      observaciones,
    };
  }, [docente, curso, anio, trimestre, fecha, pct, total, max, categoryAnalytics, entrevistaStats, fortalezasFinal, improvementAreas, observaciones]);

  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailCorreo, setEmailCorreo] = useState<string | null>(null);
  const [exportingReporte, setExportingReporte] = useState(false);

  const handlePrintReporte = async () => {
    if (!reportData || exportingReporte) return;
    setExportingReporte(true);
    await exportReporteToPdf(reportData, `reporte-${reportData.docenteNombre}-T${reportData.trimestre}-${reportData.anio}.pdf`);
    setExportingReporte(false);
  };

  const handleOpenEmailDraft = () => {
    if (!docente || !curso) return;

    const { subject, body } = buildCorreoDocente({
      docenteNombre: docente.nombre,
      cursoNombre: curso.nombre,
      trimestre,
      anio,
      pct,
      total,
      max,
      fortalezas: fortalezasFinal,
      improvementAreas,
      entrevistaGeneral: entrevistaStats.general,
      entrevistaDestacadas,
      entrevistaMejorar,
      observaciones,
    });

    setEmailSubject(subject);
    setEmailBody(body);
    setEmailCorreo(docente.correo || null);
    setEmailModalOpen(true);
  };

  const buildPayload = useCallback(
    (entrevistasState: Entrevistas) => {
      if (!docente || !curso) return null;

      const entrevistasPayload = ([1, 2] as const).map((n) => {
        const respuestas = entrevistasState[n];
        const valores = Object.values(respuestas);
        const promedio = valores.length ? Math.round((valores.reduce((a, b) => a + b, 0) / valores.length / 4) * 100) : 0;
        return { estudiante: n, respuestas, promedio };
      });

      return {
        docente_id: docente.id,
        docente_nombre: docente.nombre,
        docente_correo: docente.correo || null,
        curso_id: curso.id,
        curso_nombre: curso.nombre,
        curso_grupo: curso.grupo,
        anio,
        trimestre,
        fecha_observacion: fecha,
        puntaje_total: total,
        puntaje_maximo: max,
        porcentaje: pct,
        scores,
        observaciones,
        entrevistas: entrevistasPayload,
        fortalezas: fortalezasFinal,
      };
    },
    [docente, curso, anio, trimestre, fecha, total, max, pct, scores, observaciones, fortalezasFinal],
  );

  const persistEvaluacion = useCallback(
    async (entrevistasState: Entrevistas) => {
      const payload = buildPayload(entrevistasState);
      if (!payload) return { error: "Selecciona un docente y un curso antes de guardar." };

      if (pendingSaveRef.current) {
        await pendingSaveRef.current;
      }

      const savePromise = (async () => {
        const { id, error } = await upsertEvaluacion(evaluacionIdRef.current, payload);
        if (id) {
          evaluacionIdRef.current = id;
        }
        return { error };
      })();

      pendingSaveRef.current = savePromise;
      const result = await savePromise;
      if (pendingSaveRef.current === savePromise) {
        pendingSaveRef.current = null;
      }
      return result;
    },
    [buildPayload],
  );

  const handleSave = async () => {
    setSaveMessage("");

    if (!docente || !curso) {
      setSaveMessage("Selecciona un docente y un curso antes de guardar.");
      return;
    }

    if (!observacionCompleta) {
      setSaveMessage("Completa todos los criterios de observacion de clase antes de guardar.");
      return;
    }

    if (!isSupabaseConfigured) {
      setSaveMessage("Registro preparado localmente. Conecta Supabase para guardarlo en la nube.");
      return;
    }

    setSaving(true);
    const { error } = await persistEvaluacion(entrevistas);
    setSaveMessage(error ?? "Evaluacion guardada en Supabase.");
    setSaving(false);
  };

  const handleAvanzar = async (nextStep: number) => {
    setStep(nextStep);
    if (docente && curso && isSupabaseConfigured) {
      const { error } = await persistEvaluacion(entrevistas);
      if (error) setSaveMessage(`Error al auto-guardar: ${error}`);
    }
  };

  const handleGuardarEntrevista = async (numero: 1 | 2, respuestas: Record<number, number>) => {
    const nextEntrevistas: Entrevistas = { ...entrevistas, [numero]: respuestas };
    setEntrevistas(nextEntrevistas);
    if (docente && curso && isSupabaseConfigured) {
      const { error } = await persistEvaluacion(nextEntrevistas);
      if (error) setSaveMessage(`Error al auto-guardar: ${error}`);
    }
  };

  const resetWizard = (options: { keepDocenteCurso?: boolean } = {}) => {
    if (!options.keepDocenteCurso) {
      setSelectedDocenteId(null);
      setSelectedCursoId(null);
    }
    setScores(initialScores());
    setEntrevistas({ 1: {}, 2: {} });
    setFortalezas([]);
    setFortalezaOtro("");
    setObservaciones("");
    setSaveMessage("");
    setStep(0);
    setFecha(localDateValue());
    evaluacionIdRef.current = null;
  };

  const handleNuevaEvaluacion = () => {
    resetWizard({ keepDocenteCurso: true });
  };

  const handleNuevaEvaluacionTab = () => {
    resetWizard();
    setCoordinacionView("nueva");
  };

  /** Desde el calendario de supervision: abre la evaluacion con docente y curso ya cargados. */
  const handleIniciarSupervision = (datos: IniciarSupervision) => {
    resetWizard();
    setSelectedDocenteId(datos.docenteId);
    setSelectedCursoId(datos.cursoId);
    setAnio(datos.anio);
    setTrimestre(datos.trimestre);
    setCoordinacionView("nueva");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleEditarEvaluacion = (row: EvaluacionRow) => {
    setSelectedDocenteId(row.docente_id);
    setSelectedCursoId(row.curso_id);
    setAnio(row.anio);
    setTrimestre(row.trimestre);
    setFecha(row.fecha_observacion);

    const nextScores = initialScores();
    for (const key of Object.keys(nextScores)) {
      nextScores[Number(key)] = row.scores[key] ?? 0;
    }
    setScores(nextScores);

    setObservaciones(row.observaciones ?? "");

    const nextEntrevistas: Entrevistas = { 1: {}, 2: {} };
    for (const entrevista of row.entrevistas ?? []) {
      if (entrevista.estudiante !== 1 && entrevista.estudiante !== 2) continue;
      const respuestas: Record<number, number> = {};
      for (const [key, value] of Object.entries(entrevista.respuestas ?? {})) {
        respuestas[Number(key)] = value;
      }
      nextEntrevistas[entrevista.estudiante] = respuestas;
    }
    setEntrevistas(nextEntrevistas);

    setFortalezas(row.fortalezas ?? []);
    setFortalezaOtro("");
    evaluacionIdRef.current = row.id;
    setSaveMessage("");
    setStep(0);
    setCoordinacionView("nueva");
    handleCambiarArea("coordinacion");
  };

  const handleGenerarCorreoDesdeFila = (row: EvaluacionRow) => {
    const rowImprovementAreas = summarizeImprovementAreas(row.scores);
    const rowEntrevistaStats = summarizeEntrevistas(row.entrevistas);
    const rowPreguntas = aggregateEntrevistaPreguntas([row]);

    const { subject, body } = buildCorreoDocente({
      docenteNombre: row.docente_nombre,
      cursoNombre: row.curso_nombre,
      trimestre: row.trimestre,
      anio: row.anio,
      pct: row.porcentaje,
      total: row.puntaje_total,
      max: row.puntaje_maximo,
      fortalezas: row.fortalezas ?? [],
      improvementAreas: rowImprovementAreas,
      entrevistaGeneral: rowEntrevistaStats.general,
      entrevistaDestacadas: pickEntrevistaDestacadas(rowPreguntas),
      entrevistaMejorar: pickEntrevistaMejorar(rowPreguntas),
      observaciones: row.observaciones ?? "",
    });

    setEmailSubject(subject);
    setEmailBody(body);
    setEmailCorreo(row.docente_correo);
    setEmailModalOpen(true);
  };

  const handleVolverMenu = () => {
    resetWizard();
    setCoordinacionView("resumen");
    handleCambiarArea(null);
  };

  const handleGuardarCodigo = async (nuevoCodigo: string) => {
    setSavingCodigo(true);
    setCodigoError("");
    const { id, error } = await guardarKioscoCodigo(kioscoCodigoIdRef.current, nuevoCodigo);
    setSavingCodigo(false);
    if (error) {
      setCodigoError(error);
      return;
    }
    kioscoCodigoIdRef.current = id;
    setKioscoCodigo(nuevoCodigo);
    setCambiarCodigoOpen(false);
  };

  const handleGuardarCodigoClinica = async (nuevoCodigo: string) => {
    setSavingCodigoClinica(true);
    setCodigoClinicaError("");
    const { id, error } = await guardarClinicaCodigo(kioscoCodigoIdRef.current, nuevoCodigo);
    setSavingCodigoClinica(false);
    if (error) {
      setCodigoClinicaError(error);
      return;
    }
    kioscoCodigoIdRef.current = id;
    setClinicaCodigo(nuevoCodigo);
    setCambiarCodigoClinicaOpen(false);
  };

  /**
   * Cambiar de area vuelve a bloquear Clinica: si el equipo queda abierto en
   * el menu principal, nadie puede volver a entrar sin el codigo.
   */
  const handleCambiarArea = (area: AreaId | null) => {
    if (area !== "clinica") setClinicaDesbloqueada(false);
    setActiveArea(area);
  };

  /**
   * Enlace del recordatorio de Telegram: /?supervision=<cursoId> abre la
   * evaluacion de ese curso con el docente ya cargado. Si hace falta iniciar
   * sesion, el parametro espera en la URL hasta que haya sesion y docentes.
   */
  const supervisionEnlace = useParametroEnlace("supervision");
  useEffect(() => {
    if (!session || !supervisionEnlace.cursoId || !docentes.length) return;
    const cursoId = supervisionEnlace.cursoId;
    supervisionEnlace.consumir();
    const docenteDelCurso = docentes.find((item) => item.cursos.some((c) => c.id === cursoId));
    const cursoDelEnlace = docenteDelCurso?.cursos.find((c) => c.id === cursoId);
    if (!docenteDelCurso || !cursoDelEnlace) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- abre la evaluacion pedida por el enlace
    handleIniciarSupervision({
      docenteId: docenteDelCurso.id,
      cursoId,
      anio: cursoDelEnlace.anio,
      trimestre: cursoDelEnlace.trimestre,
    });
    handleCambiarArea("coordinacion");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo reacciona a la llegada de sesion, docentes o enlace
  }, [session, docentes, supervisionEnlace.cursoId]);

  /**
   * Enlace del aviso de entrega por Telegram: /?entregas=<cursoId> abre
   * Cursos en ese curso con la bandeja "Tareas por calificar" desplegada.
   */
  const entregasEnlace = useParametroEnlace("entregas");
  const [entregasCursoId, setEntregasCursoId] = useState<string | null>(null);
  useEffect(() => {
    if (!session || !entregasEnlace.cursoId) return;
    const cursoId = entregasEnlace.cursoId;
    entregasEnlace.consumir();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- abre la bandeja pedida por el enlace
    setEntregasCursoId(cursoId);
    handleCambiarArea("cursos");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo reacciona a la llegada de sesion o enlace
  }, [session, entregasEnlace.cursoId]);
  const limpiarEntregasCursoId = useCallback(() => setEntregasCursoId(null), []);

  // En moviles, "atras" no debe sacar al sitio publico (para eso esta el boton
  // "Pagina principal"). Dentro de un area, "atras" ofrece volver al menu,
  // con confirmacion porque salir del area descarta lo que no se haya guardado.
  const [confirmarVolverMenu, setConfirmarVolverMenu] = useState(false);
  useBloquearAtras(() => {
    if (editorPaginaOpen) setEditorPaginaOpen(false);
    else if (activeArea) setConfirmarVolverMenu(true);
    else pedirSalidaPortada();
  });

  const areaActiva = activeArea ? (AREAS.find((item) => item.id === activeArea) ?? null) : null;
  const AreaActivaIcon = activeArea ? areaIcons[activeArea] : Sparkles;

  if (!session) {
    return (
      <>
        <ConfirmarPortada />
        <LoginGate
        authLoading={authLoading}
        authMessage={authMessage}
        email={email}
        onLogin={handleLogin}
        password={password}
        setEmail={setEmail}
        setPassword={setPassword}
        />
      </>
    );
  }

  return (
    <>
      <ConfirmarPortada />
      {editorPaginaOpen ? <EditorPagina onClose={() => setEditorPaginaOpen(false)} /> : null}
      <main className="min-h-screen bg-[#060c17] text-slate-50 print-hidden">
        <section className="relative min-h-screen overflow-x-clip">
          <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-5 sm:px-6 lg:px-8">
            <header className="flex flex-col gap-5 border-b border-white/10 pb-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0">
                {/* Fila de navegacion: el retorno al menu vive aqui, pequeno y
                    lejos del area de trabajo, para no salirse por accidente. */}
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  {activeArea ? (
                    <button
                      className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/8 py-1 pl-1.5 pr-2.5 text-xs font-semibold text-slate-300 transition hover:border-emerald-300/50 hover:text-white"
                      onClick={() => handleCambiarArea(null)}
                      title="Volver al menu principal"
                      type="button"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Menu
                    </button>
                  ) : null}
                  <BotonPaginaPrincipal />
                  <button
                    className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/8 py-1 pl-2 pr-2.5 text-xs font-semibold text-slate-300 transition hover:border-emerald-300/50 hover:text-white"
                    onClick={() => setEditorPaginaOpen(true)}
                    title="Editar la portada del sitio con vista previa en tiempo real"
                    type="button"
                  >
                    <PencilLine className="h-3.5 w-3.5" />
                    Editar página
                  </button>
                  <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1 text-xs font-semibold text-emerald-100">
                    <Sparkles className="h-3.5 w-3.5" />
                    GestionesJJ
                  </span>
                  {areaActiva ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                      <ChevronRight className="h-3.5 w-3.5" />
                      {areaActiva.nombre}
                    </span>
                  ) : null}
                </div>

                {areaActiva ? (
                  <h1 className="flex items-center gap-3 text-2xl font-semibold text-white sm:text-3xl">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/8">
                      <AreaActivaIcon className="h-5 w-5 text-emerald-200" />
                    </span>
                    <span className="truncate">{areaActiva.nombre}</span>
                  </h1>
                ) : (
                  <h1 className="max-w-3xl text-4xl font-semibold text-white sm:text-6xl">
                    Centro personal de{" "}
                    <span className="bg-gradient-to-br from-emerald-200 via-emerald-100 to-sky-200 bg-clip-text text-transparent">
                      gestión y mejora continua
                    </span>
                  </h1>
                )}
              </div>

              {activeArea ? (
                /* Dentro de un area el encabezado se reduce para dejarle la
                   pantalla al trabajo: solo identidad y salida. */
                <div className="flex shrink-0 items-center gap-3 rounded-full border border-white/12 bg-white/8 py-1.5 pl-4 pr-1.5 backdrop-blur-xl">
                  <span className="text-xs font-semibold text-emerald-200">M.A. Juan J. Reyes</span>
                  <button
                    className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/8 px-3 py-1 text-xs font-semibold text-slate-300 transition hover:border-white/30 hover:text-white"
                    onClick={handleLogout}
                    type="button"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Salir
                  </button>
                </div>
              ) : (
                <div className="w-full max-w-md border border-white/12 bg-white/8 p-4 backdrop-blur-xl">
                  <div className="mb-3 flex items-center justify-between gap-2 text-sm font-semibold text-slate-100">
                    <span className="flex items-center gap-2">
                      <LockKeyhole className="h-4 w-4 text-amber-200" />
                      Acceso privado
                    </span>
                    <button
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-white"
                      onClick={handleLogout}
                      type="button"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Salir
                    </button>
                  </div>

                  <p className="text-sm text-emerald-200">M.A. Juan J. Reyes</p>
                  <button
                    className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-white"
                    onClick={() => setCambiarCodigoClinicaOpen(true)}
                    type="button"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {clinicaCodigo ? "Cambiar código de Clínica" : "Activar código de Clínica"}
                  </button>
                  <button
                    className="mt-1.5 inline-flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-white"
                    onClick={() => setCambiarCodigoOpen(true)}
                    type="button"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Cambiar codigo de modo kiosco
                  </button>
                  <button
                    className="mt-1.5 inline-flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-white"
                    onClick={() => setTelegramOpen(true)}
                    type="button"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Conectar Telegram
                  </button>
                  <button
                    className="mt-1.5 inline-flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-60"
                    disabled={respaldoDescargando}
                    onClick={handleDescargarRespaldo}
                    type="button"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {respaldoDescargando ? "Generando respaldo..." : "Descargar respaldo de datos"}
                  </button>
                  {respaldoMensaje ? <p className="mt-1 text-xs text-slate-400">{respaldoMensaje}</p> : null}
                </div>
              )}
            </header>

            <div className="flex-1">
              {activeArea === null ? (
                <AreaMenu onSelect={handleCambiarArea} />
              ) : (
                <div className="grid gap-5">
                  {activeArea === "clinica" ? (
                    clinicaDesbloqueada ? (
                      <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                        <ClinicaView />
                      </div>
                    ) : (
                      <ClinicaLock codigo={clinicaCodigo} onUnlock={() => setClinicaDesbloqueada(true)} />
                    )
                  ) : activeArea === "iglesia" ? (
                    <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                      <IglesiaView />
                    </div>
                  ) : activeArea === "cas" ? (
                    <CasView />
                  ) : activeArea === "tests" ? (
                    <TestsAdminView />
                  ) : activeArea === "pendientes" ? (
                    <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                      <PendientesView />
                    </div>
                  ) : activeArea === "cursos" ? (
                    <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                      <CursosView entregasCursoId={entregasCursoId} onEntregasAbiertas={limpiarEntregasCursoId} />
                    </div>
                  ) : activeArea === "recursos" ? (
                    <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                      <RecursosView />
                    </div>
                  ) : activeArea !== "coordinacion" ? (
                    <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                      <AreaPlaceholder areaId={activeArea} />
                    </div>
                  ) : (
                    <div className="coordinacion-scope grid gap-5">
                      <CumpleanosDocentesAlerta />
                      <CoordinacionTabs
                        alertasReuniones={alertasSeguimientos}
                        onChange={(value) => {
                          if (value === "nueva") {
                            if (coordinacionView !== "nueva" || evaluacionIdRef.current !== null) {
                              handleNuevaEvaluacionTab();
                            }
                            return;
                          }
                          setCoordinacionView(value);
                        }}
                        value={coordinacionView}
                      />

                      {coordinacionView === "resumen" ? (
                        <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                          <ConsultasView />
                        </div>
                      ) : null}

                      {coordinacionView === "informe" ? (
                        <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                          <InformeDocenteView
                            docentes={docentes}
                            onEditar={handleEditarEvaluacion}
                            onGenerarCorreo={handleGenerarCorreoDesdeFila}
                          />
                        </div>
                      ) : null}

                      {coordinacionView === "control" ? (
                        <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                          <ControlCursosView docentes={docentes} />
                        </div>
                      ) : null}

                      {coordinacionView === "presentacion" ? (
                        <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                          <PresentacionView />
                        </div>
                      ) : null}

                      {coordinacionView === "reuniones" ? (
                        <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                          <ReunionesView />
                        </div>
                      ) : null}

                      {coordinacionView === "docentes" ? (
                        <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                          <ControlDocentesView onDocentesChanged={fetchDocentes} />
                        </div>
                      ) : null}

                      {coordinacionView === "encuestas" ? (
                        <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                          <EncuestasView />
                        </div>
                      ) : null}

                      {coordinacionView === "supervision" ? (
                        <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                          <SupervisionView
                            docentes={docentes}
                            onAbrirEvaluacion={handleEditarEvaluacion}
                            onIniciar={handleIniciarSupervision}
                          />
                        </div>
                      ) : null}

                      {coordinacionView === "revision" ? (
                        <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                          <ControlRevisionView />
                        </div>
                      ) : null}

                      {coordinacionView === "calendario" ? (
                        <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                          <CalendarioAcademicoView />
                        </div>
                      ) : null}

                      {coordinacionView === "nueva" ? (
                        <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
                          <div className="border border-white/10 bg-slate-950/58 p-4 backdrop-blur-xl sm:p-5">
                            <CoordinacionPanel
                              addCursoOpen={addCursoOpen}
                              addDocenteOpen={addDocenteOpen}
                              anio={anio}
                              categoryAnalytics={categoryAnalytics}
                              completed={completed}
                              curso={curso}
                              docente={docente}
                              docentes={docentes}
                              docentesError={docentesError}
                              docentesLoading={docentesLoading}
                              entrevistas={entrevistas}
                              entrevistaStats={entrevistaStats}
                              fecha={fecha}
                              fortalezaOtro={fortalezaOtro}
                              fortalezas={fortalezas}
                              improvementAreas={improvementAreas}
                              max={max}
                              newCursoEdificio={newCursoEdificio}
                              newCursoGrupo={newCursoGrupo}
                              newCursoHorario={newCursoHorario}
                              newCursoNombre={newCursoNombre}
                              newCursoTrimestre={newCursoTrimestre}
                              newDocenteCorreo={newDocenteCorreo}
                              newDocenteFemenino={newDocenteFemenino}
                              newDocenteNombre={newDocenteNombre}
                              observaciones={observaciones}
                              observacionCompleta={observacionCompleta}
                              onAddCurso={handleCreateCurso}
                              onAddDocente={handleCreateDocente}
                              onAvanzar={handleAvanzar}
                              onGenerateEmail={handleOpenEmailDraft}
                              onIniciarEntrevista={setEntrevistaKiosco}
                              onNuevaEvaluacion={handleNuevaEvaluacion}
                              onNuevaEvaluacionCompleta={handleNuevaEvaluacionTab}
                              onPrint={handlePrintReporte}
                              printing={exportingReporte}
                              onSave={handleSave}
                              onVolverMenu={handleVolverMenu}
                              pct={pct}
                              saveMessage={saveMessage}
                              saving={saving}
                              scores={scores}
                              setAddCursoOpen={setAddCursoOpen}
                              setAddDocenteOpen={setAddDocenteOpen}
                              setAnio={setAnio}
                              setEntrevistas={setEntrevistas}
                              setFecha={setFecha}
                              setFortalezaOtro={setFortalezaOtro}
                              setFortalezas={setFortalezas}
                              setNewCursoEdificio={setNewCursoEdificio}
                              setNewCursoGrupo={setNewCursoGrupo}
                              setNewCursoHorario={setNewCursoHorario}
                              setNewCursoNombre={setNewCursoNombre}
                              setNewCursoTrimestre={setNewCursoTrimestre}
                              setNewDocenteCorreo={setNewDocenteCorreo}
                              setNewDocenteFemenino={setNewDocenteFemenino}
                              setNewDocenteNombre={setNewDocenteNombre}
                              setObservaciones={setObservaciones}
                              setScores={setScores}
                              setSelectedCursoId={setSelectedCursoId}
                              setSelectedDocenteId={setSelectedDocenteId}
                              setStep={setStep}
                              setTrimestre={setTrimestre}
                              step={step}
                              total={total}
                              totalItems={totalItems}
                              trimestre={trimestre}
                            />
                          </div>

                          <aside className="grid content-start gap-4 xl:sticky xl:top-6 xl:self-start">
                            <div className="px-1 text-xs font-semibold uppercase text-slate-400">Evaluacion en curso</div>
                            <Metric title="Rendimiento actual" value={`${pct}%`} icon={TrendingUp} detail={scoreTone(pct)} />
                            <Metric title="Criterios completados" value={`${completed}/${totalItems}`} icon={CheckCircle2} detail="Evaluacion docente" />
                            <Metric title="Periodo activo" value={`T${trimestre} ${anio}`} icon={CalendarDays} detail="Filtro de analisis" />
                            <Metric title="Entrevistas" value={`${entrevistaStats.general}%`} icon={Users} detail="Promedio estudiantil" />
                          </aside>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      <EmailDraftModal
        body={emailBody}
        correo={emailCorreo}
        onClose={() => setEmailModalOpen(false)}
        open={emailModalOpen}
        setBody={setEmailBody}
        setSubject={setEmailSubject}
        subject={emailSubject}
      />

      {entrevistaKiosco ? (
        <EntrevistaKiosk
          codigoDesbloqueo={kioscoCodigo}
          estudiante={entrevistaKiosco}
          respuestasIniciales={entrevistas[entrevistaKiosco]}
          onCerrar={() => setEntrevistaKiosco(null)}
          onGuardar={(respuestas) => handleGuardarEntrevista(entrevistaKiosco, respuestas)}
        />
      ) : null}

      <CodigoKioscoModal
        error={codigoError}
        onClose={() => {
          setCambiarCodigoOpen(false);
          setCodigoError("");
        }}
        onGuardar={handleGuardarCodigo}
        open={cambiarCodigoOpen}
        saving={savingCodigo}
      />

      <CodigoKioscoModal
        descripcion="Este codigo se pedira cada vez que entres al area de Clinica, ademas de tu contrasena. Protege los expedientes si el equipo queda con la sesion abierta."
        error={codigoClinicaError}
        onClose={() => {
          setCambiarCodigoClinicaOpen(false);
          setCodigoClinicaError("");
        }}
        onGuardar={handleGuardarCodigoClinica}
        open={cambiarCodigoClinicaOpen}
        saving={savingCodigoClinica}
        titulo="Codigo de acceso a Clinica"
      />

      <TelegramModal onClose={() => setTelegramOpen(false)} open={telegramOpen} />

      <ConfirmDialog
        confirmLabel="Sí, volver al menú"
        message="Lo que no hayas guardado en esta área se perderá."
        onCancel={() => setConfirmarVolverMenu(false)}
        onConfirm={() => {
          setConfirmarVolverMenu(false);
          handleCambiarArea(null);
        }}
        open={confirmarVolverMenu}
        title="¿Volver al menú?"
      />
    </>
  );
}

/** Lee (una vez) un parametro de enlace (?supervision=, ?entregas=) y permite quitarlo de la URL al usarlo. */
function useParametroEnlace(parametro: string) {
  const [cursoId, setCursoId] = useState<string | null>(null);
  useEffect(() => {
    const valor = new URLSearchParams(window.location.search).get(parametro);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la URL solo existe en el navegador
    if (valor) setCursoId(valor);
  }, [parametro]);
  const consumir = useCallback(() => {
    setCursoId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete(parametro);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [parametro]);
  return { cursoId, consumir };
}

function LoginGate(props: {
  authLoading: boolean;
  authMessage: string;
  email: string;
  onLogin: () => void;
  password: string;
  setEmail: (value: string) => void;
  setPassword: (value: string) => void;
}) {
  return (
    <main className="min-h-screen bg-[#060c17] text-slate-50">
      <section className="relative flex min-h-screen items-center justify-center overflow-x-hidden">
        <div className="relative z-10 w-full max-w-md border border-white/12 bg-white/8 p-6 shadow-2xl shadow-black/20 backdrop-blur-xl sm:p-8">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1 text-xs font-semibold text-emerald-100">
            <Sparkles className="h-3.5 w-3.5" />
            GestionesJJ
          </div>
          <h1 className="mt-3 text-2xl font-semibold text-white">Acceso privado</h1>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Centro personal de gestión. Ingresa con tu correo y contraseña autorizados para continuar.
          </p>

          <div className="mt-6 grid gap-3">
            <Field label="Correo electrónico">
              <input
                aria-label="Correo electrónico"
                className="field"
                value={props.email}
                onChange={(event) => props.setEmail(event.target.value)}
              />
            </Field>
            <Field label="Contraseña">
              <input
                aria-label="Contraseña"
                className="field"
                type="password"
                value={props.password}
                onChange={(event) => props.setPassword(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") props.onLogin();
                }}
                placeholder="Contraseña"
              />
            </Field>
            <button
              className="inline-flex h-11 items-center justify-center gap-2 bg-emerald-300 text-sm font-bold text-slate-950 transition hover:bg-emerald-200 disabled:opacity-60"
              disabled={props.authLoading}
              onClick={props.onLogin}
              type="button"
            >
              <LockKeyhole className="h-4 w-4" />
              {props.authLoading ? "Ingresando..." : "Entrar"}
            </button>
          </div>

          <p className="mt-3 text-xs text-slate-400">
            {isSupabaseConfigured ? props.authMessage || "Supabase listo para autenticar." : "Pendiente: variables de Supabase."}
          </p>
          <div className="mt-5">
            <BotonPaginaPrincipal />
          </div>
        </div>
      </section>
    </main>
  );
}

/** Salida al sitio publico, con confirmacion (el "atras" del navegador esta bloqueado en /admin). */
function BotonPaginaPrincipal() {
  return (
    <a
      className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/8 py-1 pl-2 pr-2.5 text-xs font-semibold text-slate-300 transition hover:border-emerald-300/50 hover:text-white"
      href="/es"
      onClick={(event) => {
        event.preventDefault();
        pedirSalidaPortada();
      }}
      title="Ir a la página principal del sitio"
    >
      <Home className="h-3.5 w-3.5" />
      Página principal
    </a>
  );
}

/** Cada area tiene su propio acento para reconocerla de un vistazo. */
const areaAcentos: Record<AreaId, { icono: string; borde: string; resplandor: string }> = {
  iglesia: { icono: "text-violet-200", borde: "border-violet-300/20", resplandor: "bg-violet-300/12" },
  clinica: { icono: "text-rose-200", borde: "border-rose-300/20", resplandor: "bg-rose-300/12" },
  coordinacion: { icono: "text-emerald-200", borde: "border-emerald-300/20", resplandor: "bg-emerald-300/12" },
  cursos: { icono: "text-sky-200", borde: "border-sky-300/20", resplandor: "bg-sky-300/12" },
  cas: { icono: "text-blue-200", borde: "border-blue-300/20", resplandor: "bg-blue-300/12" },
  tests: { icono: "text-emerald-200", borde: "border-emerald-300/20", resplandor: "bg-emerald-300/12" },
  caeduc: { icono: "text-amber-200", borde: "border-amber-300/20", resplandor: "bg-amber-300/12" },
  recursos: { icono: "text-cyan-200", borde: "border-cyan-300/20", resplandor: "bg-cyan-300/12" },
  pendientes: { icono: "text-lime-200", borde: "border-lime-300/20", resplandor: "bg-lime-300/12" },
};

function AreaMenu({ onSelect }: { onSelect: (area: AreaId) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {AREAS.map((area, indice) => {
        const Icon = areaIcons[area.id];
        const acento = areaAcentos[area.id];
        return (
          <button
            key={area.id}
            className="rise group relative flex flex-col items-start gap-5 overflow-hidden border border-white/10 bg-white/8 p-6 text-left backdrop-blur-xl transition hover:border-white/25 hover:bg-white/12"
            onClick={() => onSelect(area.id)}
            style={{ "--i": indice } as React.CSSProperties}
            type="button"
          >
            {/* Halo del acento: aparece solo al enfocar la tarjeta. */}
            <span
              aria-hidden
              className={`pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full ${acento.resplandor} opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100`}
            />

            <span
              className={`relative flex h-12 w-12 items-center justify-center rounded-2xl border ${acento.borde} ${acento.resplandor} transition duration-300 group-hover:scale-105`}
            >
              <Icon className={`h-6 w-6 ${acento.icono}`} />
            </span>

            <span className="relative">
              <span className="flex items-center gap-1.5 text-lg font-semibold text-white">
                {area.nombre}
                <ChevronRight className="h-4 w-4 -translate-x-1 text-slate-500 opacity-0 transition duration-300 group-hover:translate-x-0 group-hover:opacity-100" />
              </span>
              <span className="mt-1.5 block text-sm leading-6 text-slate-400">{area.descripcion}</span>
            </span>

            {area.id === "clinica" ? (
              <span className="relative inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <ShieldCheck className="h-3 w-3" />
                Protegida con código
              </span>
            ) : null}
          </button>
        );
      })}
      <EnlaceCentroCapacitacion indice={AREAS.length} />
      <EnlaceLeadsUpana indice={AREAS.length + 1} />
    </div>
  );
}

// Sistema de gestión alternativo (repo juanreyesr/centrodecapacitacioninternacional):
// mismo proyecto de Supabase. El enlace lleva el token de la sesión abierta aquí
// (#entrada=…); el Centro lo valida, lo cambia por una sesión propia y lo borra de la URL,
// así se entra directo al panel sin volver a escribir la contraseña.
const URL_CENTRO_CAPACITACION =
  process.env.NEXT_PUBLIC_CCI_URL ?? "https://centrodecapacitacioninternacional.vercel.app";

function EnlaceCentroCapacitacion({ indice }: { indice: number }) {
  const [token, setToken] = useState("");

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => setToken(data.session?.access_token ?? ""));
    const { data } = supabase.auth.onAuthStateChange((_evento, sesion) => setToken(sesion?.access_token ?? ""));
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <a
      className="rise group relative flex flex-col items-start gap-5 overflow-hidden border border-amber-200/15 bg-white/8 p-6 text-left backdrop-blur-xl transition hover:border-amber-200/35 hover:bg-white/12"
      href={`${URL_CENTRO_CAPACITACION}/admin${token ? `#entrada=${encodeURIComponent(token)}` : ""}`}
      referrerPolicy="no-referrer"
      rel="noopener noreferrer"
      style={{ "--i": indice } as React.CSSProperties}
      target="_blank"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-amber-200/12 opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
      />
      <span className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-200/20 bg-amber-200/12 transition duration-300 group-hover:scale-105">
        <Globe className="h-6 w-6 text-amber-100" />
      </span>
      <span className="relative">
        <span className="flex items-center gap-1.5 text-lg font-semibold text-white">
          Centro de Capacitación Internacional
          <ExternalLink className="h-4 w-4 text-slate-500 transition group-hover:text-amber-100" />
        </span>
        <span className="mt-1.5 block text-sm leading-6 text-slate-400">
          Sistema de gestión alterno: cursos, maestros, inscripciones y acceso al aula. Entra directo con tu sesión, en otra pestaña.
        </span>
      </span>
    </a>
  );
}

// UPANA Leads (repo juanreyesr/Leads-Upana): otro proyecto de Supabase. Al
// mostrar el menú se pide a /api/leads-upana/entrar un enlace mágico de un solo
// uso (vence en ~1 h), así la tarjeta abre su panel ya con la sesión iniciada.
// Tras usarlo, o cada 30 min, se pide otro. Sin la clave del proyecto en Vercel,
// la tarjeta abre su inicio de sesión. Cada registro nuevo llega por Telegram
// (aviso «leads_upana», /api/leads-upana/aviso).
function EnlaceLeadsUpana({ indice }: { indice: number }) {
  const login = `${URL_LEADS_UPANA}/admin/login`;
  const [enlace, setEnlace] = useState(login);
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => {
    let vigente = true;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      try {
        const res = await fetch("/api/leads-upana/entrar", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const json = (await res.json().catch(() => null)) as { url?: string } | null;
        if (vigente && res.ok && json?.url?.startsWith("https://")) setEnlace(json.url);
      } catch {
        // Sin red: queda el inicio de sesión.
      }
    })();
    const renovar = setInterval(() => setVuelta((v) => v + 1), 30 * 60_000);
    return () => {
      vigente = false;
      clearInterval(renovar);
    };
  }, [vuelta]);

  return (
    <a
      className="rise group relative flex flex-col items-start gap-5 overflow-hidden border border-sky-200/15 bg-white/8 p-6 text-left backdrop-blur-xl transition hover:border-sky-200/35 hover:bg-white/12"
      href={enlace}
      onClick={() => {
        // El enlace es de un solo uso: se pide uno nuevo para la próxima vez.
        setTimeout(() => setVuelta((v) => v + 1), 1500);
      }}
      referrerPolicy="no-referrer"
      rel="noopener noreferrer"
      style={{ "--i": indice } as React.CSSProperties}
      target="_blank"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-sky-200/12 opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
      />
      <span className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-200/20 bg-sky-200/12 transition duration-300 group-hover:scale-105">
        <Target className="h-6 w-6 text-sky-100" />
      </span>
      <span className="relative">
        <span className="flex items-center gap-1.5 text-lg font-semibold text-white">
          UPANA Leads
          <ExternalLink className="h-4 w-4 text-slate-500 transition group-hover:text-sky-100" />
        </span>
        <span className="mt-1.5 block text-sm leading-6 text-slate-400">
          Área administrativa de interesados en Psicología: seguimiento, reportes e importación. Entra directo, en otra pestaña.
        </span>
      </span>
    </a>
  );
}

function CoordinacionTabs({
  alertasReuniones = 0,
  onChange,
  value,
}: {
  alertasReuniones?: number;
  onChange: (value: CoordinacionView) => void;
  value: CoordinacionView;
}) {
  /* `corto` es lo que se ve en movil: con ocho pestanas, los nombres largos
     obligaban a leer la barra en cinco renglones antes de llegar al contenido. */
  const tabs: Array<{
    value: CoordinacionView;
    label: string;
    corto: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { value: "resumen", label: "Resumen general", corto: "Resumen", icon: BarChart3 },
    { value: "nueva", label: "Nueva evaluacion", corto: "Nueva", icon: Plus },
    { value: "informe", label: "Informe por docente", corto: "Informe", icon: GraduationCap },
    { value: "control", label: "Control de cursos y docentes", corto: "Cursos", icon: CalendarClock },
    { value: "presentacion", label: "Modo presentacion", corto: "Presentación", icon: Presentation },
    { value: "reuniones", label: "Reuniones con docentes", corto: "Reuniones", icon: NotebookPen },
    { value: "docentes", label: "Control de docentes", corto: "Docentes", icon: UserRoundCog },
    { value: "encuestas", label: "Encuesta estudiantil", corto: "Encuesta", icon: ClipboardList },
    { value: "supervision", label: "Programación de supervisiones", corto: "Supervisión", icon: CalendarCheck2 },
    { value: "revision", label: "Control de revisión", corto: "Revisión", icon: ClipboardCheck },
    { value: "calendario", label: "Calendario académico", corto: "Calendario", icon: CalendarDays },
  ];

  const tiraRef = useRef<HTMLDivElement | null>(null);

  /* La pestana activa se centra sola en la tira: al entrar al area o al volver
     de otra vista, el usuario ve donde esta parado sin tener que desplazarse. */
  useEffect(() => {
    const tira = tiraRef.current;
    if (!tira || tira.scrollWidth <= tira.clientWidth) return;
    const activa = tira.querySelector<HTMLElement>('[data-activa="true"]');
    activa?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [value]);

  return (
    /* En movil es una tira deslizable de un solo renglon (los margenes
       negativos la dejan llegar a los bordes de la pantalla); desde sm vuelve a
       ser una barra que se acomoda en varias lineas. */
    <div
      className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden"
      ref={tiraRef}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = value === tab.value;
        return (
          <button
            key={tab.value}
            aria-current={active ? "page" : undefined}
            className={`inline-flex shrink-0 snap-center items-center gap-2 border px-4 py-2 text-sm font-semibold whitespace-nowrap transition ${
              active
                ? "border-emerald-300/70 bg-emerald-300/14 text-white"
                : "border-white/10 bg-white/8 text-slate-300 hover:border-white/30"
            }`}
            data-activa={active}
            onClick={() => onChange(tab.value)}
            title={tab.label}
            type="button"
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="sm:hidden">{tab.corto}</span>
            <span className="hidden sm:inline">{tab.label}</span>
            {tab.value === "reuniones" && alertasReuniones > 0 ? (
              <span
                className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-400 px-1.5 text-xs font-bold text-slate-950"
                title="Tareas de seguimiento vencidas o que vencen esta semana"
              >
                {alertasReuniones}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function CoordinacionPanel(props: {
  addCursoOpen: boolean;
  addDocenteOpen: boolean;
  anio: number;
  categoryAnalytics: Array<{ categoria: string; percent: number }>;
  completed: number;
  curso: CursoRow | undefined;
  docente: DocenteRow | undefined;
  docentes: DocenteRow[];
  docentesError: string;
  docentesLoading: boolean;
  entrevistas: Entrevistas;
  entrevistaStats: { porEstudiante: Array<{ estudiante: 1 | 2; promedio: number; respondidas: number }>; general: number };
  fecha: string;
  fortalezaOtro: string;
  fortalezas: string[];
  improvementAreas: Array<{ categoria: string; texto: string; valor: number }>;
  max: number;
  newCursoEdificio: string;
  newCursoGrupo: string;
  newCursoHorario: string;
  newCursoNombre: string;
  newCursoTrimestre: Trimestre;
  newDocenteCorreo: string;
  newDocenteFemenino: boolean;
  newDocenteNombre: string;
  observaciones: string;
  observacionCompleta: boolean;
  onAddCurso: () => void;
  onAddDocente: () => void;
  onAvanzar: (nextStep: number) => void;
  onGenerateEmail: () => void;
  onIniciarEntrevista: (numero: 1 | 2) => void;
  onNuevaEvaluacion: () => void;
  onNuevaEvaluacionCompleta: () => void;
  onPrint: () => void;
  onSave: () => void;
  onVolverMenu: () => void;
  pct: number;
  printing?: boolean;
  saveMessage: string;
  saving: boolean;
  scores: Scores;
  setAddCursoOpen: (value: boolean) => void;
  setAddDocenteOpen: (value: boolean) => void;
  setAnio: (value: number) => void;
  setSelectedCursoId: (value: string | null) => void;
  setSelectedDocenteId: (value: string | null) => void;
  setEntrevistas: React.Dispatch<React.SetStateAction<Entrevistas>>;
  setFecha: (value: string) => void;
  setFortalezaOtro: (value: string) => void;
  setFortalezas: React.Dispatch<React.SetStateAction<string[]>>;
  setNewCursoEdificio: (value: string) => void;
  setNewCursoGrupo: (value: string) => void;
  setNewCursoHorario: (value: string) => void;
  setNewCursoNombre: (value: string) => void;
  setNewCursoTrimestre: (value: Trimestre) => void;
  setNewDocenteCorreo: (value: string) => void;
  setNewDocenteFemenino: (value: boolean) => void;
  setNewDocenteNombre: (value: string) => void;
  setObservaciones: (value: string) => void;
  setScores: React.Dispatch<React.SetStateAction<Scores>>;
  setStep: (value: number) => void;
  setTrimestre: (value: Trimestre) => void;
  step: number;
  total: number;
  totalItems: number;
  trimestre: Trimestre;
}) {
  const { docente, docentes, docentesLoading, docentesError, step, setStep } = props;

  const canGoNext = step < STEP_LABELS.length - 1;
  const canGoBack = step > 0;

  return (
    <div className="grid gap-5">
      <div className="flex flex-col gap-4 border-b border-white/10 pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 text-xs font-semibold uppercase text-emerald-200">
            <UserRoundCog className="h-4 w-4" />
            Coordinacion academica
          </div>
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">Evaluacion docente 360</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">
            Registro guiado por pasos: datos generales, observacion de clase, entrevistas estudiantiles y fortalezas.
          </p>
        </div>
        <button
          className="inline-flex h-11 items-center justify-center gap-2 bg-amber-300 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-200 disabled:opacity-60"
          disabled={props.saving || !props.observacionCompleta}
          onClick={props.onSave}
          title={props.observacionCompleta ? undefined : "Completa todos los criterios de observacion de clase para poder guardar"}
          type="button"
        >
          <Save className="h-4 w-4" />
          {props.saving ? "Guardando..." : "Guardar evaluacion"}
        </button>
      </div>

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {STEP_LABELS.map((label, index) => (
          <li key={label}>
            <button
              className={`w-full border px-2 py-2 text-center text-xs font-semibold transition ${
                index === step
                  ? "border-emerald-300/70 bg-emerald-300/14 text-white"
                  : index < step
                    ? "border-emerald-300/30 bg-emerald-300/5 text-emerald-200"
                    : "border-white/8 bg-slate-950/32 text-slate-400"
              }`}
              onClick={() => setStep(index)}
              type="button"
            >
              {index + 1}. {label}
            </button>
          </li>
        ))}
      </ol>

      {docentesError ? (
        <p className="border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{docentesError}</p>
      ) : null}

      {docentesLoading ? (
        <p className="text-sm text-slate-300">Cargando docentes...</p>
      ) : docentes.length === 0 ? (
        <p className="border border-white/10 bg-white/6 p-4 text-sm text-slate-300">
          Aun no hay docentes registrados. Usa &quot;Datos generales&quot; para agregar el primero.
        </p>
      ) : null}

      {step === 0 ? <StepDatosGenerales {...props} /> : null}
      {step === 1 ? <StepObservacion {...props} /> : null}
      {step === 2 ? <StepEntrevistas {...props} /> : null}
      {step === 3 ? <StepFortalezas {...props} /> : null}
      {step === 4 ? <StepResumen {...props} /> : null}

      <div className="flex items-center justify-between border-t border-white/10 pt-4">
        <button
          className="inline-flex items-center gap-2 border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-white/30 disabled:opacity-40"
          disabled={!canGoBack}
          onClick={() => setStep(Math.max(0, step - 1))}
          type="button"
        >
          <ChevronLeft className="h-4 w-4" />
          Atras
        </button>
        <span className="text-xs text-slate-400">
          Paso {step + 1} de {STEP_LABELS.length}: {docente ? docente.nombre : "Sin docente"}
        </span>
        <button
          className="inline-flex items-center gap-2 border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-white/30 disabled:opacity-40"
          disabled={!canGoNext}
          onClick={() => props.onAvanzar(Math.min(STEP_LABELS.length - 1, step + 1))}
          type="button"
        >
          Siguiente
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function StepDatosGenerales(props: Parameters<typeof CoordinacionPanel>[0]) {
  const {
    docentes,
    docente,
    curso,
    setSelectedDocenteId,
    setSelectedCursoId,
    anio,
    setAnio,
    trimestre,
    setTrimestre,
    fecha,
    setFecha,
    addDocenteOpen,
    setAddDocenteOpen,
    newDocenteNombre,
    setNewDocenteNombre,
    newDocenteCorreo,
    setNewDocenteCorreo,
    newDocenteFemenino,
    setNewDocenteFemenino,
    onAddDocente,
    addCursoOpen,
    setAddCursoOpen,
    newCursoNombre,
    setNewCursoNombre,
    newCursoHorario,
    setNewCursoHorario,
    newCursoGrupo,
    setNewCursoGrupo,
    newCursoEdificio,
    setNewCursoEdificio,
    newCursoTrimestre,
    setNewCursoTrimestre,
    onAddCurso,
  } = props;

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
        <Field label="Docente">
          <div className="flex gap-2">
            <select
              className="field"
              value={docente?.id ?? ""}
              onChange={(event) => {
                setSelectedDocenteId(event.target.value || null);
                setSelectedCursoId(null);
              }}
            >
              <option value="">Selecciona un docente</option>
              {docentes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.nombre}
                </option>
              ))}
            </select>
            <button
              className="flex h-10 w-10 shrink-0 items-center justify-center border border-white/10 bg-white/8 text-slate-200 transition hover:border-emerald-300/50"
              onClick={() => setAddDocenteOpen(!addDocenteOpen)}
              title="Agregar docente"
              type="button"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </Field>
        <Field label="Curso">
          <div className="flex gap-2">
            <select
              className="field"
              disabled={!docente}
              value={curso?.id ?? ""}
              onChange={(event) => {
                const cursoId = event.target.value || null;
                setSelectedCursoId(cursoId);
                const seleccionado = docente?.cursos.find((item) => item.id === cursoId);
                if (seleccionado) setTrimestre(seleccionado.trimestre);
              }}
            >
              <option value="">Selecciona un curso</option>
              {TRIMESTRES.map((valorTrimestre) => {
                const cursosDelTrimestre = (docente?.cursos ?? []).filter((item) => item.trimestre === valorTrimestre);
                if (!cursosDelTrimestre.length) return null;
                return (
                  <optgroup key={valorTrimestre} label={TRIMESTRE_LABELS[valorTrimestre]}>
                    {cursosDelTrimestre.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nombre} · {horarioCorto(item.horario)}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
            <button
              className="flex h-10 w-10 shrink-0 items-center justify-center border border-white/10 bg-white/8 text-slate-200 transition hover:border-emerald-300/50 disabled:opacity-40"
              disabled={!docente}
              onClick={() => setAddCursoOpen(!addCursoOpen)}
              title="Agregar curso"
              type="button"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          {curso ? (
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300">
              <CalendarClock className="h-3.5 w-3.5 text-emerald-300" />
              <span className="font-semibold text-emerald-100">{curso.horario?.trim() || "Sin horario registrado"}</span>
              <span className="inline-flex items-center gap-1 text-slate-300">
                · <Mail className="h-3.5 w-3.5 text-emerald-300" />
                <span className="select-all">{docente?.correo?.trim() || "Sin correo registrado"}</span>
              </span>
              {curso.grupo ? <span className="text-slate-400">· {curso.grupo}</span> : null}
            </span>
          ) : null}
        </Field>
        <Field label="Año">
          <input className="field" min={2024} type="number" value={anio} onChange={(event) => setAnio(Number(event.target.value))} />
        </Field>
        <Field label="Trimestre">
          <select className="field" value={trimestre} onChange={(event) => setTrimestre(Number(event.target.value) as Trimestre)}>
            {TRIMESTRES.map((value) => (
              <option key={value} value={value}>
                Trimestre {value}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {addDocenteOpen ? (
        <InlineForm title="Nuevo docente" onCancel={() => setAddDocenteOpen(false)} onSubmit={onAddDocente}>
          <input
            className="field"
            placeholder="Nombre completo"
            value={newDocenteNombre}
            onChange={(event) => setNewDocenteNombre(event.target.value)}
          />
          <input
            className="field"
            placeholder="Correo (opcional)"
            value={newDocenteCorreo}
            onChange={(event) => setNewDocenteCorreo(event.target.value)}
          />
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input checked={newDocenteFemenino} onChange={(event) => setNewDocenteFemenino(event.target.checked)} type="checkbox" />
            Femenino
          </label>
        </InlineForm>
      ) : null}

      {addCursoOpen ? (
        <InlineForm title={`Nuevo curso para ${docente?.nombre ?? ""}`} onCancel={() => setAddCursoOpen(false)} onSubmit={onAddCurso}>
          <input className="field" placeholder="Nombre del curso" value={newCursoNombre} onChange={(event) => setNewCursoNombre(event.target.value)} />
          <input className="field" placeholder="Horario" value={newCursoHorario} onChange={(event) => setNewCursoHorario(event.target.value)} />
          <input className="field" placeholder="Grupo / seccion" value={newCursoGrupo} onChange={(event) => setNewCursoGrupo(event.target.value)} />
          <input className="field" placeholder="Edificio" value={newCursoEdificio} onChange={(event) => setNewCursoEdificio(event.target.value)} />
          <select className="field" value={newCursoTrimestre} onChange={(event) => setNewCursoTrimestre(Number(event.target.value) as Trimestre)}>
            {TRIMESTRES.map((value) => (
              <option key={value} value={value}>
                Trimestre {value}
              </option>
            ))}
          </select>
        </InlineForm>
      ) : null}

      <Field label="Fecha de observacion">
        <CampoFecha onChange={setFecha} value={fecha} />
      </Field>
    </div>
  );
}

function InlineForm({
  children,
  onCancel,
  onSubmit,
  title,
}: {
  children: React.ReactNode;
  onCancel: () => void;
  onSubmit: () => void;
  title: string;
}) {
  return (
    <div className="border border-emerald-300/30 bg-emerald-300/6 p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-semibold text-emerald-100">{title}</span>
        <button onClick={onCancel} type="button">
          <X className="h-4 w-4 text-slate-400 hover:text-white" />
        </button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">{children}</div>
      <button
        className="mt-3 inline-flex items-center gap-2 bg-emerald-300 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-emerald-200"
        onClick={onSubmit}
        type="button"
      >
        <Plus className="h-4 w-4" />
        Agregar
      </button>
    </div>
  );
}

function StepObservacion(props: Parameters<typeof CoordinacionPanel>[0]) {
  const { scores, setScores, observaciones, setObservaciones } = props;

  return (
    <div className="grid gap-4">
      {CRITERIOS.map((categoria) => (
        <div key={categoria.id} className="border border-white/10 bg-white/6 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-white">{categoria.categoria}</h3>
            <span className="text-xs font-semibold text-slate-400">{categoria.items.length} criterios</span>
          </div>
          <div className="grid gap-3">
            {categoria.items.map((item) => (
              <div key={item.id} className="grid gap-3 border border-white/8 bg-slate-950/38 p-3 md:grid-cols-[1fr_auto] md:items-center">
                <p className="text-sm leading-6 text-slate-200">
                  <span className="font-semibold text-slate-500">{item.id}. </span>
                  {item.texto}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      className={`h-9 w-9 border text-sm font-bold transition ${
                        scores[item.id] === value
                          ? "border-emerald-300 bg-emerald-300 text-slate-950"
                          : "border-white/10 bg-white/8 text-slate-200 hover:border-emerald-300/50"
                      }`}
                      onClick={() => setScores((current) => ({ ...current, [item.id]: value }))}
                      title={SCORE_LABELS[value]}
                      type="button"
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      <Field label="Observaciones de clase">
        <textarea className="field min-h-28 resize-y" value={observaciones} onChange={(event) => setObservaciones(event.target.value)} />
      </Field>
    </div>
  );
}

function StepEntrevistas(props: Parameters<typeof CoordinacionPanel>[0]) {
  const { entrevistas, entrevistaStats, onIniciarEntrevista } = props;

  return (
    <div className="grid gap-4">
      <p className="text-sm leading-6 text-slate-300">
        Entrevista a dos estudiantes del curso, uno a la vez, con las mismas preguntas de seleccion multiple. Cada
        entrevista se realiza en una pantalla privada: el estudiante no ve la evaluacion del docente ni las
        respuestas del otro estudiante.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        {([1, 2] as const).map((numero) => {
          const stat = entrevistaStats.porEstudiante.find((item) => item.estudiante === numero);
          const respondidas = Object.keys(entrevistas[numero]).length;
          const completa = respondidas === ENTREVISTA_PREGUNTAS.length;

          return (
            <div key={numero} className="border border-white/10 bg-white/6 p-4">
              <div className="mb-3 flex items-center gap-2 text-base font-semibold text-white">
                <Users className="h-4 w-4 text-sky-300" />
                Estudiante {numero}
              </div>

              {completa ? (
                <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold text-emerald-200">
                  <CheckCircle2 className="h-4 w-4" />
                  Entrevista completada - {stat?.promedio ?? 0}% favorable
                </p>
              ) : respondidas > 0 ? (
                <p className="mb-3 text-xs font-semibold text-amber-200">
                  Entrevista incompleta ({respondidas}/{ENTREVISTA_PREGUNTAS.length})
                </p>
              ) : (
                <p className="mb-3 text-xs text-slate-400">Aun no se ha realizado esta entrevista.</p>
              )}

              <button
                className="inline-flex h-10 w-full items-center justify-center gap-2 border border-emerald-300/50 bg-emerald-300/10 px-4 text-sm font-bold text-emerald-100 transition hover:border-emerald-300"
                onClick={() => onIniciarEntrevista(numero)}
                type="button"
              >
                {completa ? "Repetir entrevista" : respondidas > 0 ? "Continuar entrevista" : "Iniciar entrevista"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StepFortalezas(props: Parameters<typeof CoordinacionPanel>[0]) {
  const { fortalezas, setFortalezas, fortalezaOtro, setFortalezaOtro } = props;

  const toggle = (opcion: string) => {
    setFortalezas((current) => (current.includes(opcion) ? current.filter((item) => item !== opcion) : [...current, opcion]));
  };

  return (
    <div className="grid gap-4">
      <div className="border border-white/10 bg-white/6 p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
          <Star className="h-4 w-4 text-amber-300" />
          Areas en las que mas sobresale
        </div>
        <p className="mb-3 text-xs leading-5 text-slate-400">Selecciona todas las que apliquen. Se usan para estadisticas de fortalezas.</p>
        <div className="flex flex-wrap gap-2">
          {FORTALEZAS_OPCIONES.map((opcion) => (
            <button
              key={opcion}
              className={`border px-3 py-1.5 text-xs font-semibold transition ${
                fortalezas.includes(opcion)
                  ? "border-emerald-300 bg-emerald-300 text-slate-950"
                  : "border-white/10 bg-white/8 text-slate-200 hover:border-emerald-300/50"
              }`}
              onClick={() => toggle(opcion)}
              type="button"
            >
              {opcion}
            </button>
          ))}
        </div>
        <Field label="Otra fortaleza (opcional)">
          <input className="field" value={fortalezaOtro} onChange={(event) => setFortalezaOtro(event.target.value)} />
        </Field>
      </div>
    </div>
  );
}

function StepResumen(props: Parameters<typeof CoordinacionPanel>[0]) {
  const {
    docente,
    curso,
    anio,
    trimestre,
    fecha,
    pct,
    total,
    max,
    fortalezas,
    fortalezaOtro,
    saveMessage,
    onSave,
    onPrint,
    onGenerateEmail,
    onNuevaEvaluacion,
    onNuevaEvaluacionCompleta,
    onVolverMenu,
    printing,
    saving,
    categoryAnalytics,
    improvementAreas,
    entrevistaStats,
    observacionCompleta,
  } = props;

  const puedeGenerarCorreo = Boolean(docente && curso);
  const guardadoOk = saveMessage === "Evaluacion guardada en Supabase.";

  return (
    <div className="grid gap-4">
      <div className="border border-emerald-300/30 bg-emerald-300/10 p-4">
        <div className="text-xs font-semibold uppercase text-emerald-200">Resumen del registro</div>
        <dl className="mt-3 grid gap-2 text-sm text-slate-200 sm:grid-cols-2">
          <Resumen label="Docente" value={docente?.nombre ?? "-"} />
          <Resumen label="Curso" value={curso?.nombre ?? "-"} />
          <Resumen label="Periodo" value={`Trimestre ${trimestre}, ${anio}`} />
          <Resumen label="Fecha de observacion" value={fecha} />
          <Resumen label="Resultado de observacion" value={`${pct}% (${total}/${max})`} />
          <Resumen label="Fortalezas seleccionadas" value={`${fortalezas.length + (fortalezaOtro.trim() ? 1 : 0)}`} />
        </dl>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="border border-white/10 bg-white/6 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <BarChart3 className="h-4 w-4 text-sky-300" />
            Analisis por categoria
          </div>
          <div className="grid gap-3">
            {categoryAnalytics.map((item) => (
              <div key={item.categoria}>
                <div className="mb-1 flex justify-between gap-3 text-xs text-slate-300">
                  <span className="min-w-0">{item.categoria}</span>
                  <span className="shrink-0">{item.percent}%</span>
                </div>
                <div className="h-2 bg-slate-800">
                  <div className="h-full bg-sky-300" style={{ width: `${item.percent}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border border-white/10 bg-white/6 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-sky-300" />
            Entrevistas estudiantiles
          </div>
          <div className="grid gap-3">
            {entrevistaStats.porEstudiante.map((item) => (
              <div key={item.estudiante}>
                <div className="mb-1 flex justify-between gap-3 text-xs text-slate-300">
                  <span className="min-w-0">Estudiante {item.estudiante}</span>
                  <span className="shrink-0">{item.promedio}%</span>
                </div>
                <div className="h-2 bg-slate-800">
                  <div className="h-full bg-emerald-300" style={{ width: `${item.promedio}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="border border-white/10 bg-white/6 p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <ChevronRight className="h-4 w-4 text-amber-300" />
          Areas de mejora
        </div>
        {improvementAreas.length ? (
          <div className="grid gap-2">
            {improvementAreas.map((item) => (
              <div key={`${item.categoria}-${item.texto}`} className="border border-white/8 bg-slate-950/35 p-3 text-xs leading-5 text-slate-300">
                <strong className="text-amber-200">{item.categoria}</strong>: {item.texto}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm leading-6 text-slate-300">Apareceran cuando haya criterios con punteo menor a 4.</p>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          className="inline-flex h-11 w-fit items-center justify-center gap-2 bg-amber-300 px-6 text-sm font-bold text-slate-950 transition hover:bg-amber-200 disabled:opacity-60"
          disabled={saving || !observacionCompleta}
          onClick={onSave}
          title={observacionCompleta ? undefined : "Completa todos los criterios de observacion de clase para poder guardar"}
          type="button"
        >
          <Save className="h-4 w-4" />
          {saving ? "Guardando..." : "Guardar evaluacion"}
        </button>
        <button
          className="inline-flex h-11 w-fit items-center justify-center gap-2 border border-white/10 bg-white/8 px-6 text-sm font-bold text-slate-100 transition hover:border-white/30 disabled:opacity-60"
          disabled={printing}
          onClick={onPrint}
          type="button"
        >
          <Printer className="h-4 w-4" />
          {printing ? "Generando PDF..." : "Descargar reporte en PDF"}
        </button>
        <button
          className="inline-flex h-11 w-fit items-center justify-center gap-2 border border-sky-300/40 bg-sky-300/10 px-6 text-sm font-bold text-sky-100 transition hover:border-sky-300/70 disabled:opacity-40"
          disabled={!puedeGenerarCorreo}
          onClick={onGenerateEmail}
          title={puedeGenerarCorreo ? undefined : "Selecciona un docente y un curso primero"}
          type="button"
        >
          <Mail className="h-4 w-4" />
          Generar correo para el docente
        </button>
      </div>

      {!observacionCompleta ? (
        <p className="border border-amber-300/30 bg-amber-300/10 p-3 text-sm text-amber-100">
          Completa todos los criterios en &quot;Observacion de clase&quot; para poder guardar la evaluacion.
        </p>
      ) : null}

      {saveMessage ? <p className="border border-white/10 bg-white/8 p-3 text-sm text-slate-200">{saveMessage}</p> : null}

      {guardadoOk ? (
        <div className="flex flex-wrap gap-3 border-t border-white/10 pt-4">
          <button
            className="inline-flex h-11 w-fit items-center justify-center gap-2 border border-emerald-300/50 bg-emerald-300/10 px-6 text-sm font-bold text-emerald-100 transition hover:border-emerald-300"
            onClick={onNuevaEvaluacion}
            type="button"
          >
            <Plus className="h-4 w-4" />
            Nueva evaluacion (mismo docente y curso)
          </button>
          <button
            className="inline-flex h-11 w-fit items-center justify-center gap-2 border border-emerald-300/50 bg-white/8 px-6 text-sm font-bold text-slate-100 transition hover:border-emerald-300/70"
            onClick={onNuevaEvaluacionCompleta}
            type="button"
          >
            <Plus className="h-4 w-4" />
            Comenzar otra evaluacion (elegir docente)
          </button>
          <button
            className="inline-flex h-11 w-fit items-center justify-center gap-2 border border-white/10 bg-white/8 px-6 text-sm font-bold text-slate-100 transition hover:border-white/30"
            onClick={onVolverMenu}
            type="button"
          >
            <ChevronLeft className="h-4 w-4" />
            Volver al menu principal
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Resumen({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase text-slate-400">{label}</dt>
      <dd className="font-semibold text-white">{value}</dd>
    </div>
  );
}

function AreaPlaceholder({ areaId }: { areaId: AreaId }) {
  const area = AREAS.find((item) => item.id === areaId)!;
  const Icon = areaIcons[area.id];

  return (
    <div className="flex min-h-[620px] flex-col justify-between gap-8">
      <div>
        <div className="mb-4 flex h-14 w-14 items-center justify-center bg-white/10">
          <Icon className="h-7 w-7 text-emerald-200" />
        </div>
        <h2 className="text-3xl font-semibold text-white">{area.nombre}</h2>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-300">{area.descripcion}</p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {["Registros", "Analisis", "Seguimiento"].map((item) => (
          <div key={item} className="border border-white/10 bg-white/6 p-4">
            <ListChecks className="mb-3 h-5 w-5 text-sky-300" />
            <div className="text-sm font-semibold">{item}</div>
            <p className="mt-2 text-xs leading-5 text-slate-400">Modulo preparado para la siguiente fase.</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Field({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <label className="grid gap-1.5">
      <span className="text-xs font-semibold uppercase text-slate-400">{label}</span>
      {children}
    </label>
  );
}

function Metric({
  detail,
  icon: Icon,
  title,
  value,
}: {
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  value: string;
}) {
  return (
    <div className="border border-white/10 bg-white/8 p-4 backdrop-blur-xl">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase text-slate-400">{title}</span>
        <Icon className="h-4 w-4 text-emerald-300" />
      </div>
      <div className="text-3xl font-semibold text-white">{value}</div>
      <div className="mt-1 text-sm text-slate-300">{detail}</div>
    </div>
  );
}
