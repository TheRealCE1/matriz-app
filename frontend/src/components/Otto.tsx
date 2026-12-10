import { useEffect, useState } from 'react';

// Lo define public/vendor/faq-bot.js, cargado en index.html.
declare global {
  interface Window {
    FaqBot?: {
      init(options: object): { open(): void; close(): void; ask(i: number): void; destroy(): void };
    };
  }
}

const SEEN_KEY = 'matrices:otto-visto';

/** staff: solo para Smart Factory y RH (el rol Usuario solo tiene Buscar personas). */
const FAQS: { q: string; a: string; staff?: boolean }[] = [
  {
    q: '¿Cómo busco a una persona?',
    a: 'En Buscar personas escribe la nómina o el nombre (no importan acentos ni mayúsculas). También puedes pulsar Escanear QR y leer su gafete con la cámara.',
  },
  {
    q: '¿Qué significan 25, 50, 75 y 100 %?',
    a: 'Es el nivel de la persona en cada operación, y el círculo se llena según el nivel:\n• 25 % Opera\n• 50 % Hábil\n• 75 % Prepara\n• 100 % Enseña',
  },
  {
    q: '¿Cómo cambio entre las dos matrices?',
    a: 'Arriba de las pestañas están los botones Matriz de Habilidades y Matriz de Competencias. Cada uno muestra solo sus propias pestañas.',
    staff: true,
  },
  {
    q: '¿Cómo registro una certificación?',
    a: 'Abre el perfil de la persona y pulsa Certificar. Elige el nivel en Certificación, llena Motivo, Horas y Realizada, y pulsa Registrar.',
    staff: true,
  },
  {
    q: '¿Cómo actualizo los datos con un Excel?',
    a: 'Ve a Importar datos, elige el archivo y pulsa Importar: la app reconoce el tipo de archivo por su contenido. El headcount y las evaluaciones primero muestran una vista previa; revísala y pulsa Aplicar cambios.',
    staff: true,
  },
  {
    q: '¿Qué significan C y P en competencias?',
    a: 'C es un curso completado y P uno pendiente (programado). Los cursos N/A no aplican a la persona y no cuentan en el avance.',
    staff: true,
  },
  {
    q: '¿Cómo veo el avance de un área?',
    a: 'En cada matriz de competencias, el panel Avance por área muestra una barra por área contra la meta de 80 %. Al dar clic en una barra, toda la página se filtra por esa área.',
    staff: true,
  },
  {
    q: '¿Cómo se calcula el cumplimiento del plan anual?',
    a: 'Para cada curso se divide Completado entre Planeado (con un máximo de 100 %), y se promedian los cursos. Los cursos que todavía no tienen asistencia registrada no cuentan.',
    staff: true,
  },
  {
    q: '¿Cómo cambio mi contraseña?',
    a: 'En la pestaña Mi contraseña escribe la actual y la nueva. Si olvidaste la actual, pide a un administrador que te asigne una temporal.',
  },
];

/** OTTO (Optimizador Tecnológico de Tus Operaciones), robot de preguntas frecuentes. El globo se
 *  abre solo la primera vez. Montado una vez en Layout. */
export function Otto({ staff }: { staff: boolean }) {
  // Se lee fuera del efecto porque StrictMode ejecuta los efectos dos veces en desarrollo.
  const [firstVisit] = useState(() => localStorage.getItem(SEEN_KEY) === null);

  useEffect(() => {
    localStorage.setItem(SEEN_KEY, 'si');
    const bot = window.FaqBot?.init({
      name: 'OTTO',
      greeting:
        '¡Hola! Soy OTTO, el Optimizador Tecnológico de Tus Operaciones. ¿En qué te ayudo con Matrices?',
      faqs: FAQS.filter((f) => staff || !f.staff).map(({ q, a }) => ({ q, a })),
      openOnLoad: firstVisit,
      openDelay: 900,
      // La app puede vivir en una subruta (BASE_PATH): se resuelve contra <base href>.
      threeUrl: new URL('vendor/three.r128.min.js', document.baseURI).href,
    });
    return () => bot?.destroy();
  }, [firstVisit, staff]);

  return null;
}
