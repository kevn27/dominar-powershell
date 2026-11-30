/* ================= Temario (estructura del curso de Pearson en LinkedIn Learning) ================= */
const R = String.raw;
const str = o => typeof o === 'string';
const used = (r, name) => r.cmds.some(c => c.toLowerCase() === name.toLowerCase());
const has = (r, re) => re.test(r.src);
const outStr = (r, re) => r.out.some(o => str(o) && re.test(o));
const MODULES = [];
const M = m => MODULES.push(m);

M({ id: 'introduccion', n: 'Intro', title: 'Introducción', en: 'Introduction',
  sum: 'Qué es PowerShell, qué versiones existen y cómo vas a practicar en esta consola.',
  lessons: [
    { t: '¿Qué es PowerShell?', b: R`<p>PowerShell es tres cosas a la vez: una <strong>consola</strong> donde escribes comandos, un <strong>lenguaje de scripting</strong> para automatizar tareas y un <strong>motor de automatización</strong> que usan herramientas como Exchange, Azure o Microsoft 365.</p><p>Su gran diferencia con la consola clásica (<code>cmd.exe</code>) o con Bash es que los comandos no devuelven texto, sino <strong>objetos .NET</strong> con propiedades y métodos. Eso permite filtrar, ordenar y transformar resultados sin recortar texto.</p>`,
      c: R`$PSVersionTable`, k: 'Los comandos de PowerShell devuelven objetos, no texto.' },
    { t: 'Windows PowerShell 5.1 y PowerShell 7', b: R`<p>Conviven dos productos:</p><ul><li><strong>Windows PowerShell 5.1</strong> (<code>powershell.exe</code>): viene con Windows, usa .NET Framework y ya no recibe novedades.</li><li><strong>PowerShell 7</strong> (<code>pwsh.exe</code>): multiplataforma (Windows, macOS, Linux), de código abierto y basado en .NET moderno.</li></ul><p>Se instalan <em>en paralelo</em>: instalar la 7 no elimina la 5.1. Este simulador imita PowerShell 7.4 en Windows.</p>`,
      c: R`$PSVersionTable.PSVersion`, k: 'pwsh.exe es PowerShell 7; powershell.exe es Windows PowerShell 5.1.' },
    { t: 'Cómo usar esta consola', b: R`<p>La consola de la derecha es un simulador de PowerShell que se ejecuta en tu navegador. No toca tu equipo: todo ocurre en un Windows imaginario llamado <code>PC-ALUMNO</code>, con el usuario <code>alumno</code> y tres servidores (<code>SRV-WEB01</code>, <code>SRV-SQL01</code>, <code>SRV-DC01</code>).</p><ul><li><kbd>Enter</kbd> ejecuta; <kbd>Mayús</kbd>+<kbd>Enter</kbd> añade una línea.</li><li><kbd>Tab</kbd> autocompleta comandos, parámetros y rutas.</li><li><kbd>↑</kbd> y <kbd>↓</kbd> recorren el historial.</li><li>El botón <strong>Probar</strong> de cada ejemplo lo copia en la consola.</li></ul>`,
      c: R`Get-ChildItem`, k: 'Experimenta sin miedo: el simulador se puede reiniciar cuando quieras.' },
    { t: 'Tu primer cmdlet', b: R`<p>Los comandos nativos de PowerShell se llaman <strong>cmdlets</strong> y siguen el patrón <code>Verbo-Sustantivo</code>: <code>Get-Date</code>, <code>Get-Process</code>, <code>Stop-Service</code>. El verbo dice qué haces y el sustantivo sobre qué.</p><p>Prueba <code>Get-Date</code> y después <code>Get-Location</code> para ver la carpeta en la que estás.</p>`,
      c: R`Get-Date`, k: 'Verbo-Sustantivo: el verbo es la acción, el sustantivo es el objeto.' },
  ],
  tasks: [
    { t: R`Muestra la información de versión con la variable automática <code>$PSVersionTable</code>.`, h: 'Escribe el nombre de la variable, con el signo $.', s: R`$PSVersionTable`, ok: r => has(r, /\$psversiontable/i) && !r.error },
    { t: R`Muestra la fecha y la hora actuales.`, h: 'El verbo es Get y el sustantivo es Date.', s: R`Get-Date`, ok: (r, q) => r.out.some(q.isDate) },
    { t: R`Averigua en qué carpeta estás ahora mismo.`, h: 'Get-Location (o su alias pwd).', s: R`Get-Location`, ok: r => used(r, 'Get-Location') },
  ],
  quiz: [
    { q: '¿Cuál es el ejecutable de PowerShell 7?', o: ['pwsh.exe', 'powershell.exe', 'cmd.exe', 'ps7.exe'], a: 0, w: 'powershell.exe abre Windows PowerShell 5.1; pwsh.exe abre PowerShell 7.' },
    { q: '¿Qué devuelve un cmdlet como Get-Process?', o: ['Texto plano con columnas', 'Objetos .NET con propiedades y métodos', 'Un archivo XML', 'Solo números'], a: 1, w: 'Por eso puedes ordenar por CPU o filtrar por nombre sin recortar texto.' },
    { q: 'Si instalas PowerShell 7 en Windows…', o: ['Se elimina Windows PowerShell 5.1', 'Ambas versiones conviven', 'Debes desinstalar cmd.exe', 'Windows deja de arrancar scripts'], a: 1, w: 'Se instalan en paralelo (side-by-side).' },
    { q: '¿Qué tecla autocompleta comandos, parámetros y rutas?', o: ['F1', 'Ctrl+C', 'Tab', 'Esc'], a: 2, w: 'Tab es tu mejor aliada: evita errores de escritura.' },
  ] });

M({ id: 'fundamentos', n: '1', title: 'Fundamentos de PowerShell', en: 'PowerShell Basics',
  sum: 'Verbo-Sustantivo, la «santísima trinidad» de la ayuda (Get-Command, Get-Help, Get-Member), alias y navegación.',
  lessons: [
    { t: 'Verbos aprobados', b: R`<p>Microsoft mantiene una lista de <strong>verbos aprobados</strong> (Get, Set, New, Remove, Start, Stop…). Gracias a ella puedes adivinar comandos: si existe <code>Get-Service</code>, seguramente existan <code>Start-Service</code> y <code>Stop-Service</code>.</p><p><code>Get-Verb</code> muestra la lista y su grupo (Common, Data, Lifecycle, Security…).</p>`,
      c: R`Get-Verb -Group Lifecycle`, k: 'Los verbos son predecibles: aprende unos pocos y adivinarás el resto.' },
    { t: 'Get-Command: encuentra comandos', b: R`<p><code>Get-Command</code> busca entre todos los comandos disponibles. Filtra por verbo, por sustantivo o con comodines (<code>*</code>).</p><ul><li><code>Get-Command -Verb Stop</code></li><li><code>Get-Command -Noun Service</code></li><li><code>Get-Command *process*</code></li></ul>`,
      c: R`Get-Command -Noun Service`, k: 'Si no sabes cómo se llama un comando, pregúntale a Get-Command.' },
    { t: 'Get-Help: el manual integrado', b: R`<p><code>Get-Help</code> explica cualquier cmdlet: qué hace, su sintaxis y ejemplos. La primera vez muestra una ayuda parcial; <code>Update-Help</code> descarga la completa.</p><ul><li><code>Get-Help Get-Process -Examples</code> muestra solo ejemplos.</li><li><code>Get-Help Get-Process -Online</code> abre la documentación web.</li><li><code>Get-Help about_Operators</code> abre temas conceptuales <code>about_*</code>.</li></ul><p>En la sintaxis, lo que va entre corchetes es opcional y <code>&lt;string[]&gt;</code> indica el tipo de valor que espera.</p>`,
      c: R`Get-Help Get-Process -Examples`, k: 'Get-Help responde a «¿cómo se usa?».' },
    { t: 'Get-Member: qué hay dentro de un objeto', b: R`<p>El tercer comando imprescindible es <code>Get-Member</code> (alias <code>gm</code>). Recibe objetos por la canalización y enumera su <strong>tipo</strong>, sus <strong>propiedades</strong> (datos) y sus <strong>métodos</strong> (acciones).</p><p>Úsalo siempre que no sepas qué propiedades puedes filtrar u ordenar.</p>`,
      c: R`Get-Service | Get-Member`, k: 'Get-Command (qué hay), Get-Help (cómo se usa), Get-Member (qué contiene).' },
    { t: 'Alias: atajos familiares', b: R`<p>Muchos comandos tienen <strong>alias</strong> cortos o conocidos de otras consolas: <code>ls</code> y <code>dir</code> son <code>Get-ChildItem</code>; <code>cd</code> es <code>Set-Location</code>; <code>cat</code> es <code>Get-Content</code>.</p><p>Son cómodos al escribir, pero en scripts usa el nombre completo: es más legible y algunos alias no existen en Linux (allí <code>ls</code> ejecuta el <code>ls</code> del sistema).</p>`,
      c: R`Get-Alias -Definition Get-ChildItem`, k: 'Alias para teclear rápido; nombres completos para scripts.' },
    { t: 'Navegar por el sistema de archivos', b: R`<p>Moverse es igual que en otras consolas, pero con cmdlets:</p><ul><li><code>Get-Location</code> (<code>pwd</code>): dónde estás.</li><li><code>Set-Location</code> (<code>cd</code>): cambiar de carpeta. <code>cd ..</code> sube un nivel, <code>cd ~</code> va a tu carpeta personal y <code>cd -</code> vuelve a la anterior.</li><li><code>Get-ChildItem</code> (<code>ls</code>, <code>dir</code>): lista el contenido.</li></ul>`,
      c: R`Set-Location C:\Windows
Get-ChildItem`, k: 'Usa Tab para completar rutas: escribe cd Doc y pulsa Tab.' },
  ],
  tasks: [
    { t: R`Lista todos los comandos cuyo sustantivo sea <code>Process</code>.`, h: 'Get-Command tiene un parámetro -Noun.', s: R`Get-Command -Noun Process`, ok: (r, q) => r.out.length >= 3 && r.out.every(o => /-Process$/i.test(q.toStr(q.getMember(o, 'Name')))) },
    { t: R`Descubre a qué cmdlet apunta el alias <code>gci</code>.`, h: 'Get-Alias recibe el nombre del alias.', s: R`Get-Alias gci`, ok: r => r.out.some(o => o && /^gci -> Get-ChildItem/i.test(String(o.Name))) },
    { t: R`Muestra solo los ejemplos de ayuda de <code>Get-Service</code>.`, h: 'Get-Help admite el modificador -Examples.', s: R`Get-Help Get-Service -Examples`, ok: r => used(r, 'Get-Help') && has(r, /get-service/i) && has(r, /-ex/i) },
    { t: R`Lista el contenido de la carpeta <code>Documents</code> de tu usuario.`, h: 'Puedes entrar con cd Documents y usar ls, o escribir Get-ChildItem ~\Documents.', s: R`Get-ChildItem ~\Documents`, ok: r => r.out.some(o => o && /^C:\\Users\\alumno\\Documents\\/i.test(String(o.FullName || ''))) },
  ],
  quiz: [
    { q: '¿Qué cmdlet muestra la lista de verbos aprobados?', o: ['Get-Command', 'Get-Verb', 'Get-Help', 'Get-Alias'], a: 1, w: 'Get-Verb lista los verbos y el grupo al que pertenecen.' },
    { q: '¿Para qué sirve Get-Member?', o: ['Para ver los miembros de un grupo de Active Directory', 'Para ver el tipo, las propiedades y los métodos de un objeto', 'Para buscar comandos', 'Para actualizar la ayuda'], a: 1, w: 'Recibe objetos por la canalización y describe su estructura.' },
    { q: '¿Qué hace Update-Help?', o: ['Actualiza PowerShell a la última versión', 'Descarga los archivos de ayuda completos', 'Abre la ayuda en el navegador', 'Borra la caché de comandos'], a: 1, w: 'Sin ella, Get-Help muestra una ayuda parcial generada automáticamente.' },
    { q: '¿Por qué conviene evitar alias como ls en los scripts?', o: ['Son más lentos', 'Son menos legibles y pueden comportarse distinto en otras plataformas', 'Están prohibidos en scripts', 'No admiten parámetros'], a: 1, w: 'En Linux, ls ejecuta el programa nativo y devuelve texto, no objetos.' },
  ] });

M({ id: 'cmdlets', n: '2', title: 'Trabajar con cmdlets', en: 'Working with PowerShell cmdlets',
  sum: 'Parámetros, la canalización de objetos y los cmdlets que filtran, ordenan, miden y dan formato.',
  lessons: [
    { t: 'Parámetros con nombre, posicionales y modificadores', b: R`<p>Los cmdlets se ajustan con <strong>parámetros</strong> que empiezan por guion: <code>Get-Process -Name chrome</code>.</p><ul><li><strong>Posicionales</strong>: algunos no necesitan su nombre si van en su sitio. <code>Get-Process chrome</code> equivale a lo anterior.</li><li><strong>Modificadores</strong> (switch): no llevan valor, solo se activan: <code>Get-ChildItem -Recurse</code>.</li><li>Puedes <strong>abreviar</strong> el nombre mientras no sea ambiguo: <code>-Desc</code> en lugar de <code>-Descending</code>.</li></ul>`,
      c: R`Get-Process -Name chrome`, k: 'Get-Help muestra qué parámetros son posicionales.' },
    { t: 'La canalización (|)', b: R`<p>La barra vertical <code>|</code> envía los <strong>objetos</strong> que produce un comando al siguiente, uno a uno. Así se construyen cadenas muy expresivas:</p><p><code>Get-Process | Sort-Object CPU -Descending | Select-Object -First 5</code></p><p>Se lee de izquierda a derecha: «obtén los procesos, ordénalos por CPU de mayor a menor y quédate con los 5 primeros».</p>`,
      c: R`Get-Process | Sort-Object CPU -Descending | Select-Object -First 5`, k: 'Por la canalización viajan objetos completos, no líneas de texto.' },
    { t: 'Filtrar con Where-Object', b: R`<p><code>Where-Object</code> (alias <code>?</code> o <code>where</code>) deja pasar solo los objetos que cumplen una condición.</p><ul><li>Sintaxis simplificada: <code>Get-Service | Where-Object Status -eq Running</code></li><li>Con bloque de script: <code>Get-Process | Where-Object { $_.CPU -gt 50 }</code></li></ul><p><code>$_</code> (o <code>$PSItem</code>) es el objeto que pasa en ese momento. Consejo de rendimiento: si un cmdlet ya filtra (como <code>-Name</code>), úsalo; filtra lo más a la izquierda posible.</p>`,
      c: R`Get-Service | Where-Object Status -eq Running`, k: '$_ es «el objeto actual» dentro de un bloque de script.' },
    { t: 'Seleccionar, ordenar, medir y agrupar', b: R`<ul><li><code>Select-Object</code>: elige propiedades (<code>Name, Id</code>) o un número de objetos (<code>-First 3</code>, <code>-Last 2</code>).</li><li><code>Sort-Object</code>: ordena por una o varias propiedades; <code>-Descending</code> invierte el orden.</li><li><code>Measure-Object</code>: cuenta, suma, media, máximo y mínimo.</li><li><code>Group-Object</code>: agrupa por el valor de una propiedad.</li></ul>`,
      c: R`Get-Service | Group-Object Status
Get-Process | Measure-Object WS -Sum -Average`, k: 'Select elige, Sort ordena, Measure calcula y Group agrupa.' },
    { t: 'Dar formato a la salida', b: R`<p>PowerShell decide solo si muestra una tabla o una lista, pero puedes forzarlo:</p><ul><li><code>Format-Table</code> (<code>ft</code>) con las columnas que quieras y <code>-AutoSize</code>.</li><li><code>Format-List</code> (<code>fl</code>); <code>Format-List *</code> enseña todas las propiedades.</li></ul><p>Regla de oro: <strong>formatea al final</strong>. Los cmdlets <code>Format-*</code> producen objetos de formato que ya no sirven para ordenar, exportar ni filtrar.</p>`,
      c: R`Get-Service WinRM | Format-List *`, k: 'Format-* siempre en el último lugar de la canalización.' },
    { t: 'Actuar con seguridad: -WhatIf y -Confirm', b: R`<p>Los cmdlets que cambian cosas (Stop, Remove, Set…) admiten <code>-WhatIf</code>: muestran <em>qué harían</em> sin hacerlo. <code>-Confirm</code> pide confirmación antes de cada acción.</p><p>Acostúmbrate a probar primero con <code>-WhatIf</code>, sobre todo con comodines o canalizaciones largas.</p>`,
      c: R`Get-Process notepad | Stop-Process -WhatIf`, k: 'Antes de borrar o detener algo, -WhatIf.' },
  ],
  tasks: [
    { t: R`Muestra los 3 procesos que más memoria (<code>WS</code>) están usando.`, h: 'Ordena por WS de mayor a menor y selecciona los 3 primeros.', s: R`Get-Process | Sort-Object WS -Descending | Select-Object -First 3`, ok: (r, q) => r.out.length === 3 && ['Teams', 'Code', 'chrome'].every(n => r.out.some(o => q.toStr(q.getMember(o, 'Name')) === n)) },
    { t: R`Lista solo los servicios que están detenidos (<code>Stopped</code>).`, h: 'Where-Object Status -eq Stopped', s: R`Get-Service | Where-Object Status -eq Stopped`, ok: (r, q) => r.out.length >= 3 && r.out.every(o => q.toStr(q.getMember(o, 'Status')) === 'Stopped') },
    { t: R`Cuenta cuántos procesos de <code>chrome</code> hay en ejecución.`, h: 'Get-Process chrome | Measure-Object', s: R`Get-Process chrome | Measure-Object`, ok: (r, q) => has(r, /chrome/i) && r.out.some(o => o === 3 || (q.getMember(o, 'Count') === 3 && /measure/i.test(q.typeName(o)))) },
    { t: R`Simula detener el proceso <code>notepad</code> sin detenerlo de verdad.`, h: 'Añade -WhatIf a Stop-Process.', s: R`Stop-Process -Name notepad -WhatIf`, ok: r => used(r, 'Stop-Process') && has(r, /notepad/i) && has(r, /-wh/i) },
  ],
  quiz: [
    { q: 'Dentro de Where-Object { … }, ¿qué representa $_?', o: ['La variable de error', 'El objeto que está pasando por la canalización', 'El resultado del comando anterior completo', 'La carpeta actual'], a: 1, w: '$_ y $PSItem son lo mismo: el objeto actual.' },
    { q: '¿Por qué Format-Table debe ir al final de la canalización?', o: ['Porque es lento', 'Porque produce objetos de formato, no los objetos originales', 'Porque solo funciona con texto', 'No importa dónde vaya'], a: 1, w: 'Después de Format-Table ya no puedes ordenar ni exportar los datos reales.' },
    { q: 'Get-Service WinRM y Get-Service -Name WinRM…', o: ['Hacen lo mismo: -Name es posicional', 'El primero da error', 'El primero busca por DisplayName', 'El segundo es más lento'], a: 0, w: 'Name es el parámetro de la posición 0.' },
    { q: '¿Qué hace el parámetro -WhatIf?', o: ['Pide confirmación', 'Muestra lo que haría el comando sin ejecutarlo', 'Ejecuta el comando en segundo plano', 'Activa el modo detallado'], a: 1, w: 'Ideal para comprobar el alcance de una acción peligrosa.' },
  ] });

M({ id: 'scripting', n: '3', title: 'Técnicas básicas de scripting', en: 'Basic Scripting Techniques',
  sum: 'Variables, tipos, cadenas, arrays, tablas hash, operadores y tu primer script .ps1.',
  lessons: [
    { t: 'Variables y tipos', b: R`<p>Una variable empieza por <code>$</code> y guarda cualquier objeto: <code>$nombre = "Ana"</code>, <code>$edad = 34</code>, <code>$procesos = Get-Process</code>. Los nombres no distinguen mayúsculas.</p><p>PowerShell deduce el tipo, pero puedes fijarlo con un <strong>acelerador de tipo</strong>: <code>[int]$edad = "34"</code>. Para ver el tipo usa <code>.GetType()</code>.</p><p>Curiosidad: <code>[int]2.5</code> da 2 y <code>[int]3.5</code> da 4, porque .NET redondea al par más cercano (redondeo bancario).</p>`,
      c: R`$edad = 34
$edad.GetType().Name
[int]"42" + 8`, k: 'Las variables guardan objetos, no solo texto.' },
    { t: 'Cadenas: comillas simples y dobles', b: R`<ul><li>Comillas <strong>simples</strong>: texto literal. <code>'Hola $n'</code> muestra <code>$n</code> tal cual.</li><li>Comillas <strong>dobles</strong>: expanden variables. <code>"Hola $n"</code> muestra el valor.</li><li>Para propiedades o expresiones usa una <strong>subexpresión</strong>: <code>"Día: $((Get-Date).Day)"</code>. Sin ella, <code>"$p.Name"</code> no funciona como esperas.</li><li>El operador <code>-f</code> da formato: <code>"{0} tiene {1:N2} €" -f "Ana", 1234.5</code></li></ul>`,
      c: R`$n = "Ana"
'Hola $n'
"Hola $n"
"Mañana será $((Get-Date).AddDays(1).DayOfWeek)"`, k: 'Simples = literal; dobles = expandible; $( ) para expresiones.' },
    { t: 'Arrays y tablas hash', b: R`<p>Un <strong>array</strong> es una lista: <code>$colores = "rojo","verde","azul"</code> o <code>@()</code>. Se indexa desde 0 (<code>$colores[0]</code>) y desde el final con negativos (<code>$colores[-1]</code>). <code>+=</code> crea un array nuevo con el elemento añadido.</p><p>Una <strong>tabla hash</strong> guarda pares clave-valor: <code>$p = @{Nombre="Ana"; Edad=34}</code>. Accede con <code>$p.Nombre</code> o <code>$p["Nombre"]</code>. Con <code>[PSCustomObject]@{...}</code> obtienes un objeto de verdad.</p>`,
      c: R`$colores = "rojo","verde","azul"
$colores[0]
$colores.Count
$persona = @{Nombre = "Ana"; Edad = 34}
$persona.Nombre`, k: 'Arrays: listas ordenadas. Tablas hash: clave → valor.' },
    { t: 'Operadores', b: R`<p>PowerShell no usa <code>==</code> ni <code>&gt;</code> para comparar, sino operadores con guion:</p><ul><li>Comparación: <code>-eq -ne -gt -ge -lt -le</code></li><li>Patrones: <code>-like</code> (comodines) y <code>-match</code> (expresiones regulares)</li><li>Colecciones: <code>-contains</code> y <code>-in</code></li><li>Lógicos: <code>-and -or -not</code> (o <code>!</code>)</li><li>Texto: <code>-replace -split -join</code></li></ul><p>No distinguen mayúsculas; para distinguirlas añade una c: <code>-ceq</code>. Cuidado: <code>&gt;</code> es una <em>redirección</em> a archivo.</p>`,
      c: R`5 -gt 3
"PowerShell" -like "Power*"
"hola" -eq "HOLA"
1,2,3 -contains 2`, k: 'Compara con -eq, -gt, -like… nunca con == o >.' },
    { t: 'Tu primer script .ps1', b: R`<p>Un script es un archivo de texto con extensión <code>.ps1</code>. Se ejecuta indicando su ruta: <code>.\script.ps1</code>. PowerShell no ejecuta scripts de la carpeta actual sin el <code>.\</code> por seguridad.</p><p>La <strong>directiva de ejecución</strong> decide qué scripts pueden ejecutarse: <code>Restricted</code> (ninguno), <code>RemoteSigned</code> (locales sí; descargados, solo firmados), <code>AllSigned</code>, <code>Unrestricted</code> y <code>Bypass</code>. Consúltala con <code>Get-ExecutionPolicy -List</code>.</p><p>Un script recibe datos con un bloque <code>param()</code> al principio.</p>`,
      c: R`Set-Location ~\Desktop
Get-Content .\script.ps1
.\script.ps1 -Nombre Ana`, k: 'Ejecuta scripts con .\nombre.ps1 y revisa la directiva con Get-ExecutionPolicy.' },
    { t: 'Comentarios', b: R`<p>Todo lo que va detrás de <code>#</code> en una línea es un comentario. Para varias líneas usa un bloque <code>&lt;# ... #&gt;</code>. Comenta el <em>porqué</em>, no el <em>qué</em>: el código ya dice lo que hace.</p>`,
      c: R`# Esto es un comentario
<# Y esto un bloque
   de varias líneas #>
"El comentario no se ejecuta"`, k: 'Comenta la intención, no lo obvio.' },
  ],
  tasks: [
    { t: R`Crea una variable <code>$nombre</code> con tu nombre y muéstrala dentro de una frase con comillas dobles.`, h: R`$nombre = "Ana"; "Me llamo $nombre"`, s: R`$nombre = "Ana"
"Me llamo $nombre"`, ok: (r, q) => { const n = q.v('nombre'); return str(n) && n.length > 0 && r.out.some(o => str(o) && o.includes(n) && o !== n); } },
    { t: R`Crea una tabla hash <code>$persona</code> con las claves <code>Nombre</code> y <code>Edad</code>.`, h: R`Usa @{ Clave = valor; Clave2 = valor2 }`, s: R`$persona = @{Nombre = "Ana"; Edad = 34}`, ok: (r, q) => { const h = q.v('persona'); return !!h && q.getMember(h, 'Nombre') !== null && q.getMember(h, 'Edad') !== null; } },
    { t: R`Crea un script <code>saludo.ps1</code> con <code>Set-Content</code> y ejecútalo.`, h: R`Set-Content .\saludo.ps1 '"Hola desde mi script"' y luego .\saludo.ps1`, s: R`Set-Content -Path .\saludo.ps1 -Value '"Hola desde mi script"'
.\saludo.ps1`, ok: r => r.cmds.some(c => /saludo\.ps1$/i.test(c)) && !r.error },
    { t: R`Comprueba con <code>-like</code> si la cadena <code>'PowerShell'</code> empieza por <code>'Power'</code>.`, h: R`Los comodines de -like son * y ?.`, s: R`'PowerShell' -like 'Power*'`, ok: r => has(r, /-like/i) && r.out.includes(true) },
  ],
  quiz: [
    { q: "Si $n = 'Ana', ¿qué muestra 'Hola $n' (comillas simples)?", o: ['Hola Ana', 'Hola $n', 'Un error', 'Hola'], a: 1, w: 'Las comillas simples no expanden variables.' },
    { q: '¿Qué devuelve "5" + 3?', o: ['8', '"53"', 'Un error', '"8"'], a: 1, w: 'El operando de la izquierda manda: si es texto, se concatena.' },
    { q: '¿Qué directiva permite scripts locales pero exige firma a los descargados de Internet?', o: ['Restricted', 'AllSigned', 'RemoteSigned', 'Bypass'], a: 2, w: 'RemoteSigned es la habitual en servidores y la que instala PowerShell 7.' },
    { q: '¿Cómo ejecutas script.ps1 si está en la carpeta actual?', o: ['script.ps1', 'run script.ps1', '.\\script.ps1', 'Start-Script script.ps1'], a: 2, w: 'PowerShell no carga comandos de la carpeta actual sin la ruta explícita.' },
  ] });

M({ id: 'control', n: '4', title: 'Estructuras de control y lógica', en: 'Control Structures and Logic',
  sum: 'Decisiones con if y switch, bucles foreach, for, while y do, y cómo cortarlos con break y continue.',
  lessons: [
    { t: 'if, elseif y else', b: R`<p>Ejecuta código según una condición. La condición va entre paréntesis y el bloque entre llaves:</p><p>Cualquier valor puede evaluarse como verdadero o falso: <code>0</code>, <code>""</code>, <code>$null</code> y los arrays vacíos son falsos.</p>`,
      c: R`$hora = (Get-Date).Hour
if ($hora -lt 12) {
  "Buenos días"
} elseif ($hora -lt 20) {
  "Buenas tardes"
} else {
  "Buenas noches"
}`, k: 'if ( condición ) { … } — sin then ni end if.' },
    { t: 'switch', b: R`<p>Cuando comparas un valor con muchos casos, <code>switch</code> es más claro que una cadena de <code>elseif</code>. Admite <code>-Wildcard</code>, <code>-Regex</code>, condiciones con <code>{ $_ -gt 10 }</code> y un caso <code>default</code>.</p><p>Si le pasas un array, evalúa cada elemento.</p>`,
      c: R`$codigo = 404
switch ($codigo) {
  200     { "OK" }
  404     { "No encontrado" }
  500     { "Error del servidor" }
  default { "Desconocido" }
}`, k: 'switch evalúa todos los casos que coinciden; usa break para parar en el primero.' },
    { t: 'foreach y ForEach-Object', b: R`<ul><li>La <strong>instrucción</strong> <code>foreach ($x in $coleccion) { }</code> recorre una colección que ya tienes en memoria.</li><li>El <strong>cmdlet</strong> <code>ForEach-Object</code> (alias <code>%</code>) procesa objetos a medida que llegan por la canalización.</li></ul><p>Las dos sirven para lo mismo; elige la que haga el código más legible.</p>`,
      c: R`$servidores = Get-Content ~\Documents\servidores.txt
foreach ($s in $servidores) {
  "Comprobando $s"
}
1..3 | ForEach-Object { "Número $_" }`, k: 'foreach para colecciones; ForEach-Object para canalizaciones.' },
    { t: 'for, while y do', b: R`<ul><li><code>for (inicio; condición; paso) { }</code>: bucle con contador.</li><li><code>while (condición) { }</code>: repite mientras se cumpla; puede no ejecutarse nunca.</li><li><code>do { } while (condición)</code> o <code>do { } until (condición)</code>: se ejecuta al menos una vez.</li></ul><p>El simulador corta los bucles infinitos tras muchas iteraciones.</p>`,
      c: R`for ($i = 1; $i -le 3; $i++) { "Vuelta $i" }
$n = 0
while ($n -lt 3) { $n++ }
"n vale $n"`, k: 'for para contar, while para esperar una condición, do para «al menos una vez».' },
    { t: 'break y continue', b: R`<p><code>continue</code> salta a la siguiente vuelta del bucle; <code>break</code> sale del bucle por completo.</p><p>Cuidado: dentro de <code>ForEach-Object</code>, <code>break</code> no se comporta como en un bucle, sino que detiene toda la canalización. Úsalos en <code>foreach</code>, <code>for</code>, <code>while</code> y <code>switch</code>.</p>`,
      c: R`foreach ($n in 1..10) {
  if ($n % 2 -eq 0) { continue }
  if ($n -gt 7) { break }
  "Impar: $n"
}`, k: 'continue = siguiente vuelta; break = salir del bucle.' },
  ],
  tasks: [
    { t: R`Escribe un <code>if</code> con <code>else</code> que muestre <code>Mañana</code> si la hora actual es menor que 12 y <code>Tarde</code> en otro caso.`, h: R`(Get-Date).Hour te da la hora.`, s: R`if ((Get-Date).Hour -lt 12) { "Mañana" } else { "Tarde" }`, ok: r => has(r, /\bif\s*\(/i) && has(r, /\belse\b/i) && r.out.some(o => str(o)) },
    { t: R`Con un <code>foreach</code>, muestra <code>Servidor: NOMBRE</code> por cada línea de <code>~\Documents\servidores.txt</code>.`, h: R`Guarda Get-Content en una variable y recórrela.`, s: R`foreach ($s in Get-Content ~\Documents\servidores.txt) { "Servidor: $s" }`, ok: r => has(r, /foreach|%/i) && r.out.filter(o => str(o) && /SRV-(WEB01|SQL01|DC01)/.test(o) && !/^SRV-\w+$/.test(o)).length === 3 },
    { t: R`Con un bucle <code>for</code>, haz una cuenta atrás del 10 al 1.`, h: R`for ($i = 10; $i -ge 1; $i--) { $i }`, s: R`for ($i = 10; $i -ge 1; $i--) { $i }`, ok: r => has(r, /\bfor\s*\(/i) && r.out.length === 10 && r.out.every((o, i) => o === 10 - i) },
    { t: R`Con <code>switch</code>, convierte <code>$codigo = 404</code> en el texto <code>No encontrado</code> (200 → OK, cualquier otro → Desconocido).`, h: 'Mira el ejemplo de la lección sobre switch.', s: R`$codigo = 404
switch ($codigo) { 200 { "OK" } 404 { "No encontrado" } default { "Desconocido" } }`, ok: r => has(r, /switch/i) && outStr(r, /no encontrado/i) },
  ],
  quiz: [
    { q: '¿Qué operador significa «mayor o igual»?', o: ['>=', '-ge', '-gte', '=>'], a: 1, w: '-ge = greater or equal.' },
    { q: '¿Cuál es la diferencia entre foreach y ForEach-Object?', o: ['Ninguna, son alias', 'foreach es una instrucción del lenguaje; ForEach-Object es un cmdlet que procesa la canalización', 'ForEach-Object solo funciona con números', 'foreach no admite colecciones'], a: 1, w: 'foreach necesita la colección completa; ForEach-Object procesa objeto a objeto.' },
    { q: '¿Qué hace continue dentro de un bucle?', o: ['Sale del bucle', 'Salta a la siguiente iteración', 'Repite la iteración actual', 'Termina el script'], a: 1, w: 'break sale; continue pasa a la siguiente vuelta.' },
    { q: '¿Cuántas veces se ejecuta el bloque de do { "x" } while ($false)?', o: ['Ninguna', 'Una', 'Infinitas', 'Da error'], a: 1, w: 'do comprueba la condición al final, así que el bloque se ejecuta al menos una vez.' },
  ] });

M({ id: 'errores', n: '5', title: 'Manejo de errores y diagnóstico', en: 'Error Handling and Troubleshooting',
  sum: 'Errores terminantes y no terminantes, -ErrorAction, try/catch/finally, $Error y cómo investigar problemas.',
  lessons: [
    { t: 'Dos tipos de errores', b: R`<ul><li><strong>No terminantes</strong>: el cmdlet informa del problema y sigue. Por ejemplo, <code>Get-Item</code> con un archivo que no existe: muestra el error y el script continúa.</li><li><strong>Terminantes</strong>: detienen la instrucción o el script, como <code>throw</code> o una división entre cero.</li></ul><p>PowerShell 7 muestra los errores en formato compacto (<em>ConciseView</em>): el comando que falló y el mensaje.</p>`,
      c: R`Get-Item .\noexiste.txt
"El script continúa"`, k: 'La mayoría de errores de cmdlets son no terminantes.' },
    { t: '-ErrorAction y $ErrorActionPreference', b: R`<p>Controlas qué pasa con los errores no terminantes con <code>-ErrorAction</code> (alias <code>-EA</code>):</p><ul><li><code>Continue</code> (predeterminado): muestra el error y sigue.</li><li><code>SilentlyContinue</code>: no lo muestra, pero lo guarda en <code>$Error</code>.</li><li><code>Stop</code>: lo convierte en terminante (necesario para <code>try/catch</code>).</li><li><code>Ignore</code>: ni lo muestra ni lo guarda.</li></ul><p><code>$ErrorActionPreference</code> cambia el comportamiento por defecto. <code>$?</code> indica si el último comando tuvo éxito.</p>`,
      c: R`Get-Item .\noexiste.txt -ErrorAction SilentlyContinue
$?`, k: '-ErrorAction Stop es la llave para atrapar errores de cmdlets.' },
    { t: 'try, catch y finally', b: R`<p><code>try</code> contiene el código que puede fallar; <code>catch</code> se ejecuta si hay un error <em>terminante</em>; <code>finally</code> se ejecuta siempre (útil para cerrar conexiones o limpiar).</p><p>Dentro de <code>catch</code>, <code>$_</code> es el error. Su mensaje está en <code>$_.Exception.Message</code>. Puedes atrapar tipos concretos: <code>catch [System.Management.Automation.ItemNotFoundException]</code>.</p>`,
      c: R`try {
  Get-Content .\noexiste.txt -ErrorAction Stop
} catch {
  "No se pudo leer: $($_.Exception.Message)"
} finally {
  "Fin del intento"
}`, k: 'Sin -ErrorAction Stop, un error no terminante no llega al catch.' },
    { t: '$Error y Get-Error', b: R`<p><code>$Error</code> es un array con los errores de la sesión; <code>$Error[0]</code> es el más reciente. En PowerShell 7, <code>Get-Error</code> muestra todos los detalles del último error: tipo de excepción, categoría y en qué comando ocurrió.</p>`,
      c: R`Get-Item .\falta.txt
$Error[0].Exception.Message
Get-Error`, k: '$Error[0] siempre es el último error.' },
    { t: 'Lanzar tus propios errores', b: R`<p>En tus scripts y funciones:</p><ul><li><code>throw "mensaje"</code> genera un error terminante.</li><li><code>Write-Error "mensaje"</code> genera uno no terminante.</li><li><code>Write-Warning</code> y <code>Write-Verbose</code> informan sin ser errores.</li></ul>`,
      c: R`function Dividir($a, $b) {
  if ($b -eq 0) { throw "No se puede dividir entre cero" }
  $a / $b
}
Dividir 10 2
Dividir 10 0`, k: 'throw detiene; Write-Error informa y deja continuar.' },
    { t: 'Diagnóstico de problemas', b: R`<p>Cuando algo falla, investiga en orden: lee el mensaje completo, revisa <code>Get-Error</code>, ejecuta con <code>-Verbose</code> y consulta los registros de eventos con <code>Get-WinEvent</code>.</p><p><code>Get-WinEvent -FilterHashtable @{LogName='System'; Level=2}</code> muestra solo errores (nivel 2). Los niveles son 1 crítico, 2 error, 3 advertencia y 4 información.</p>`,
      c: R`Get-WinEvent -FilterHashtable @{LogName = 'System'; Level = 2}`, k: 'Los registros de eventos suelen explicar por qué falló un servicio.' },
  ],
  tasks: [
    { t: R`Dentro de <code>try/catch</code>, intenta leer <code>.\noexiste.txt</code> y muestra el mensaje del error.`, h: R`Recuerda -ErrorAction Stop y $_.Exception.Message.`, s: R`try { Get-Content .\noexiste.txt -ErrorAction Stop } catch { $_.Exception.Message }`, ok: r => has(r, /\btry\b/i) && has(r, /\bcatch\b/i) && outStr(r, /Cannot find path/i) },
    { t: R`Provoca un error y después muestra el mensaje del más reciente usando <code>$Error</code>.`, h: R`$Error[0].Exception.Message`, s: R`Get-Item .\falta.txt; $Error[0].Exception.Message`, ok: (r, q) => has(r, /\$error\s*\[\s*0\s*\]/i) && q.errors().length > 0 && r.out.length > 0 },
    { t: R`Muestra solo los eventos de error (Level 2) del registro <code>System</code>.`, h: R`Get-WinEvent con -FilterHashtable y Level = 2.`, s: R`Get-WinEvent -FilterHashtable @{LogName = 'System'; Level = 2}`, ok: (r, q) => used(r, 'Get-WinEvent') && r.out.length > 0 && r.out.every(o => q.getMember(o, 'Level') === 2) },
    { t: R`El servicio <code>MSSQLSERVER</code> no arranca. Intenta iniciarlo y después encuentra en los eventos el motivo (evento 7000).`, h: 'Start-Service MSSQLSERVER y luego busca en Get-WinEvent.', s: R`Start-Service MSSQLSERVER
Get-WinEvent -LogName System | Where-Object Id -eq 7000`, ok: (r, q) => used(r, 'Get-WinEvent') && r.out.some(o => q.getMember(o, 'Id') === 7000) },
  ],
  quiz: [
    { q: '¿Qué necesita un error no terminante de un cmdlet para llegar al bloque catch?', o: ['Nada', '-ErrorAction Stop', '-Verbose', 'Write-Error'], a: 1, w: 'catch solo atrapa errores terminantes.' },
    { q: '¿Qué contiene $Error[0]?', o: ['El primer error de la sesión', 'El error más reciente', 'El número de errores', 'Nada si no hay try'], a: 1, w: '$Error funciona como una pila: el índice 0 es el último.' },
    { q: '¿Cuándo se ejecuta el bloque finally?', o: ['Solo si hay error', 'Solo si no hay error', 'Siempre', 'Nunca en PowerShell 7'], a: 2, w: 'Por eso es ideal para liberar recursos.' },
    { q: '¿Qué valor de -ErrorAction oculta el error pero lo guarda en $Error?', o: ['Ignore', 'Stop', 'SilentlyContinue', 'Inquire'], a: 2, w: 'Ignore ni siquiera lo guarda.' },
  ] });
M({ id: 'funciones', n: '6', title: 'Funciones', en: 'Functions',
  sum: 'Empaqueta código reutilizable: parámetros, valores devueltos, funciones avanzadas, canalización y ámbitos.',
  lessons: [
    { t: 'Tu primera función', b: R`<p>Una función es un bloque de código con nombre. La defines con <code>function Nombre { … }</code> y la llamas escribiendo su nombre, como un cmdlet.</p><p>Sigue el patrón Verbo-Sustantivo con un verbo aprobado: <code>Get-Saludo</code> mejor que <code>Saludar</code>. Así tus funciones parecen cmdlets nativos.</p>`,
      c: R`function Get-Saludo { "¡Hola desde una función!" }
Get-Saludo`, k: 'Una función bien nombrada se usa igual que un cmdlet.' },
    { t: 'Parámetros con param()', b: R`<p>Declara los datos que recibe la función en un bloque <code>param()</code>. Puedes indicar el <strong>tipo</strong> y un <strong>valor por defecto</strong>:</p><p>Al llamarla, pasa los valores por nombre (<code>-Nombre Ana</code>) o por posición (<code>Ana</code>).</p>`,
      c: R`function Get-Saludo {
  param(
    [string]$Nombre = "mundo",
    [int]$Veces = 1
  )
  1..$Veces | ForEach-Object { "Hola, $Nombre" }
}
Get-Saludo -Nombre Ana -Veces 2`, k: 'param() define la «interfaz» de tu función.' },
    { t: 'Obligatorios, modificadores y validación', b: R`<ul><li><code>[Parameter(Mandatory)]</code>: el parámetro es obligatorio.</li><li><code>[switch]$Force</code>: un modificador que vale <code>$true</code> si aparece.</li><li><code>[ValidateSet("Rojo","Verde")]</code>: solo acepta esos valores (y Tab los autocompleta en PowerShell real).</li></ul>`,
      c: R`function Set-Semaforo {
  param(
    [Parameter(Mandatory)]
    [ValidateSet("Rojo", "Ambar", "Verde")]
    [string]$Color,
    [switch]$Parpadeo
  )
  "Semáforo en $Color" + $(if ($Parpadeo) { " (parpadeando)" })
}
Set-Semaforo -Color Verde -Parpadeo
Set-Semaforo -Color Azul`, k: 'Valida la entrada en param() y tu función fallará pronto y con claridad.' },
    { t: 'Qué devuelve una función', b: R`<p>En PowerShell una función devuelve <strong>todo lo que se escribe en la canalización</strong>, no solo lo que va tras <code>return</code>. <code>return</code> simplemente sale de la función (y puede enviar un último valor).</p><p><code>Write-Host</code> escribe en pantalla pero <em>no</em> devuelve nada: no lo uses para producir resultados.</p>`,
      c: R`function Get-Datos {
  Write-Host "Esto solo se ve en pantalla"
  "Esto se devuelve"
  return 42
  "Esto nunca se ejecuta"
}
$resultado = Get-Datos
$resultado`, k: 'Toda la salida no capturada forma parte del resultado.' },
    { t: 'Funciones avanzadas y canalización', b: R`<p>Con <code>[CmdletBinding()]</code> tu función gana los parámetros comunes (<code>-Verbose</code>, <code>-ErrorAction</code>, <code>-WhatIf</code>…).</p><p>Para aceptar objetos por la canalización marca el parámetro con <code>ValueFromPipeline</code> y coloca el trabajo en un bloque <code>process</code>, que se ejecuta una vez por cada objeto. <code>begin</code> y <code>end</code> se ejecutan una sola vez, antes y después.</p>`,
      c: R`function Get-Cuadrado {
  [CmdletBinding()]
  param([Parameter(Mandatory, ValueFromPipeline)][int]$Numero)
  process {
    Write-Verbose "Calculando $Numero al cuadrado"
    $Numero * $Numero
  }
}
1..4 | Get-Cuadrado
Get-Cuadrado 5 -Verbose`, k: 'process { } = una vez por objeto de la canalización.' },
    { t: 'Ámbitos (scope)', b: R`<p>Una función puede <em>leer</em> las variables de quien la llama, pero si <em>asigna</em> una variable, crea una copia local que desaparece al salir. Así no rompes variables ajenas por accidente.</p><p>Si de verdad necesitas cambiar una variable externa, usa <code>$script:</code> o <code>$global:</code>, aunque es mejor devolver el valor.</p>`,
      c: R`$color = "azul"
function Cambiar-Color { $color = "rojo"; "Dentro: $color" }
Cambiar-Color
"Fuera: $color"`, k: 'Las asignaciones dentro de una función son locales.' },
    { t: 'Ayuda basada en comentarios', b: R`<p>Si escribes un bloque de comentario con palabras clave como <code>.SYNOPSIS</code>, <code>.DESCRIPTION</code> y <code>.EXAMPLE</code>, <code>Get-Help</code> mostrará la ayuda de tu función como la de cualquier cmdlet.</p>`,
      c: R`function Get-Doble {
  <#
  .SYNOPSIS
  Devuelve el doble de un número.
  .EXAMPLE
  Get-Doble -Numero 21
  #>
  param([double]$Numero)
  $Numero * 2
}
Get-Help Get-Doble`, k: 'Documenta tus funciones: tu yo del futuro lo agradecerá.' },
  ],
  tasks: [
    { t: R`Crea una función <code>Get-Doble</code> con un parámetro <code>-Numero</code> que devuelva el doble y pruébala con 21.`, h: R`function Get-Doble { param($Numero) $Numero * 2 }`, s: R`function Get-Doble { param([double]$Numero) $Numero * 2 }
Get-Doble -Numero 21`, ok: (r, q) => !!q.func('Get-Doble') && r.out.includes(42) },
    { t: R`Escribe una función que convierta grados Celsius a Fahrenheit (<code>C × 9 / 5 + 32</code>) y úsala con 100.`, h: 'El resultado debe ser 212.', s: R`function ConvertTo-Fahrenheit { param([double]$Celsius) $Celsius * 9 / 5 + 32 }
ConvertTo-Fahrenheit 100`, ok: (r, q) => r.cmds.some(c => q.func(c)) && r.out.includes(212) },
    { t: R`Crea una función que acepte números por la canalización y devuelva cada uno multiplicado por 10. Pruébala con <code>1..3 | TuFuncion</code>.`, h: R`Usa ValueFromPipeline y un bloque process { }.`, s: R`function Get-PorDiez { param([Parameter(ValueFromPipeline)][int]$N) process { $N * 10 } }
1..3 | Get-PorDiez`, ok: (r, q) => r.cmds.some(c => q.func(c)) && has(r, /\|/) && r.out.length === 3 && [10, 20, 30].every((v, i) => r.out[i] === v) },
  ],
  quiz: [
    { q: '¿Qué devuelve una función de PowerShell?', o: ['Solo el valor de return', 'Todo lo que se escribe en la canalización', 'Lo que muestra Write-Host', 'Nada si no hay return'], a: 1, w: 'Cualquier salida no capturada forma parte del resultado.' },
    { q: '¿Qué atributo convierte una función en «avanzada»?', o: ['[Advanced()]', '[CmdletBinding()]', '[Function()]', '[Pipeline()]'], a: 1, w: 'Añade los parámetros comunes como -Verbose o -ErrorAction.' },
    { q: '¿Cuándo se ejecuta el bloque process?', o: ['Una vez al principio', 'Una vez por cada objeto de la canalización', 'Solo si hay errores', 'Una vez al final'], a: 1, w: 'begin y end se ejecutan una sola vez.' },
    { q: 'Si dentro de una función haces $x = 5 y fuera ya existía $x = 1, al salir $x vale…', o: ['5', '1', '$null', 'Da error'], a: 1, w: 'La asignación creó una variable local en el ámbito de la función.' },
  ] });

M({ id: 'archivos', n: '7', title: 'El sistema de archivos y el registro', en: 'The File System and Registry',
  sum: 'Proveedores y unidades, archivos y carpetas, contenido de texto, búsquedas, registro de Windows y variables de entorno.',
  lessons: [
    { t: 'Proveedores y unidades (PSDrives)', b: R`<p>PowerShell trata muchos almacenes de datos como si fueran discos gracias a los <strong>proveedores</strong>: el sistema de archivos (<code>C:</code>), el registro (<code>HKCU:</code>, <code>HKLM:</code>), las variables de entorno (<code>Env:</code>), los alias, las funciones…</p><p>Por eso los mismos cmdlets (<code>Get-ChildItem</code>, <code>Set-Location</code>, <code>Get-Item</code>) sirven en todos ellos.</p>`,
      c: R`Get-PSDrive`, k: 'Mismos cmdlets, distintos almacenes: esa es la idea de los proveedores.' },
    { t: 'Crear, copiar, mover y borrar', b: R`<ul><li><code>New-Item -ItemType Directory -Path .\Proyectos</code> crea una carpeta (o el atajo <code>mkdir</code>).</li><li><code>New-Item .\nota.txt -Value "texto"</code> crea un archivo.</li><li><code>Copy-Item</code>, <code>Move-Item</code> y <code>Rename-Item</code> copian, mueven y renombran. Para copiar una carpeta con su contenido añade <code>-Recurse</code>.</li><li><code>Remove-Item</code> borra; con carpetas llenas necesita <code>-Recurse</code>. Pruébalo antes con <code>-WhatIf</code>.</li><li><code>Test-Path</code> comprueba si algo existe.</li></ul>`,
      c: R`New-Item -ItemType Directory -Path ~\Proyectos
New-Item ~\Proyectos\nota.txt -Value "Primera nota"
Copy-Item ~\Proyectos\nota.txt ~\Proyectos\nota-copia.txt
Get-ChildItem ~\Proyectos`, k: 'Test-Path antes de crear; -WhatIf antes de borrar.' },
    { t: 'Leer y escribir archivos de texto', b: R`<ul><li><code>Get-Content</code> lee un archivo y devuelve <strong>una cadena por línea</strong>; <code>-Raw</code> lo devuelve entero; <code>-Tail 5</code>, las últimas líneas.</li><li><code>Set-Content</code> escribe (reemplaza el contenido).</li><li><code>Add-Content</code> añade al final.</li><li><code>Out-File</code> guarda la salida formateada de cualquier comando.</li></ul>`,
      c: R`Set-Content ~\diario.txt "Lunes: empecé con PowerShell"
Add-Content ~\diario.txt "Martes: aprendí la canalización"
Get-Content ~\diario.txt`, k: 'Get-Content devuelve un array de líneas, listo para recorrer.' },
    { t: 'Buscar archivos y texto', b: R`<p><code>Get-ChildItem -Recurse -Filter *.txt</code> busca archivos en subcarpetas. Para buscar <em>dentro</em> de los archivos usa <code>Select-String</code>, el equivalente a <code>grep</code>: devuelve el archivo, el número de línea y la línea.</p><p>Ojo: no distingue mayúsculas por defecto, así que <code>ERROR</code> también encuentra «errores». Usa <code>-CaseSensitive</code> si lo necesitas.</p>`,
      c: R`Get-ChildItem ~ -Recurse -Filter *.txt
Select-String -Path ~\Downloads\setup.log -Pattern "ERROR" -CaseSensitive`, k: 'Get-ChildItem busca archivos; Select-String busca texto.' },
    { t: 'El registro como una unidad', b: R`<p>El registro de Windows se recorre como carpetas: las <strong>claves</strong> son carpetas y los <strong>valores</strong> son propiedades de esas claves.</p><ul><li><code>HKCU:</code> → HKEY_CURRENT_USER (tu usuario)</li><li><code>HKLM:</code> → HKEY_LOCAL_MACHINE (todo el equipo; cambiarlo requiere ser administrador)</li></ul>`,
      c: R`Set-Location HKCU:\Software
Get-ChildItem
Get-ItemProperty .\DemoApp`, k: 'Claves = carpetas; valores = propiedades.' },
    { t: 'Leer y cambiar valores del registro', b: R`<ul><li><code>Get-ItemProperty</code> lee los valores de una clave; <code>Get-ItemPropertyValue</code> devuelve uno directamente.</li><li><code>Set-ItemProperty</code> cambia (o crea) un valor.</li><li><code>New-Item</code> crea una clave y <code>New-ItemProperty</code> un valor con tipo (<code>DWord</code>, <code>String</code>…).</li></ul><p>Haz siempre una copia o usa <code>-WhatIf</code> antes de tocar el registro de un equipo real.</p>`,
      c: R`Get-ItemPropertyValue "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion" -Name ProductName, CurrentBuild
New-Item HKCU:\Software\MiApp
New-ItemProperty HKCU:\Software\MiApp -Name Intentos -Value 3 -PropertyType DWord`, k: 'Curiosidad real: Windows 11 sigue diciendo «Windows 10» en ProductName; mira CurrentBuild.' },
    { t: 'Variables de entorno', b: R`<p>La unidad <code>Env:</code> contiene las variables de entorno. Léelas con <code>$env:NOMBRE</code>: <code>$env:USERNAME</code>, <code>$env:COMPUTERNAME</code>, <code>$env:PATH</code>…</p><p>Asignar <code>$env:MI_VAR = "valor"</code> solo dura la sesión actual.</p>`,
      c: R`$env:USERNAME
$env:Path -split ';'
Get-ChildItem Env: | Where-Object Name -like "*PROCESSOR*"`, k: '$env:VARIABLE para leer y escribir variables de entorno.' },
  ],
  tasks: [
    { t: R`Crea la carpeta <code>Proyectos</code> dentro de <code>Documents</code> y, dentro, un archivo <code>ideas.txt</code> con el texto <code>Automatizar informes</code>.`, h: R`New-Item -ItemType Directory y después New-Item con -Value.`, s: R`New-Item -ItemType Directory -Path ~\Documents\Proyectos
New-Item ~\Documents\Proyectos\ideas.txt -Value "Automatizar informes"`, ok: (r, q) => { const f = q.file('C:\\Users\\alumno\\Documents\\Proyectos\\ideas.txt'); return !!f && /automatizar informes/i.test(f.content || ''); } },
    { t: R`Encuentra las líneas que contienen <code>ERROR</code> en <code>~\Downloads\setup.log</code>.`, h: 'Select-String -Path … -Pattern …', s: R`Select-String -Path ~\Downloads\setup.log -Pattern ERROR`, ok: (r, q) => used(r, 'Select-String') && r.out.filter(o => /ERROR/.test(q.toStr(q.getMember(o, 'Line')))).length >= 2 },
    { t: R`Lee del registro el número de compilación de Windows (<code>CurrentBuild</code>) en <code>HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion</code>.`, h: 'Get-ItemProperty o Get-ItemPropertyValue. Pon la ruta entre comillas porque tiene espacios.', s: R`Get-ItemPropertyValue "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion" -Name CurrentBuild`, ok: (r, q) => r.out.some(o => o === '22631' || q.getMember(o, 'CurrentBuild') === '22631') },
    { t: R`Cambia el valor <code>Theme</code> de <code>HKCU:\Software\DemoApp</code> a <code>Light</code>.`, h: 'Set-ItemProperty -Path … -Name Theme -Value Light', s: R`Set-ItemProperty -Path HKCU:\Software\DemoApp -Name Theme -Value Light`, ok: (r, q) => q.reg('HKCU:\\Software\\DemoApp', 'Theme') === 'Light' },
  ],
  quiz: [
    { q: '¿Qué cmdlet muestra las unidades disponibles (C:, HKCU:, Env:…)?', o: ['Get-Volume', 'Get-PSDrive', 'Get-Disk', 'Get-Location'], a: 1, w: 'Cada PSDrive pertenece a un proveedor.' },
    { q: 'En el proveedor del registro…', o: ['Las claves son archivos', 'Las claves son como carpetas y los valores como propiedades', 'Los valores son carpetas', 'No se puede usar Get-ChildItem'], a: 1, w: 'Por eso se leen con Get-ItemProperty.' },
    { q: '¿Qué cmdlet añade texto al final de un archivo sin borrar lo que había?', o: ['Set-Content', 'Out-File', 'Add-Content', 'New-Item'], a: 2, w: 'Set-Content reemplaza; Add-Content añade.' },
    { q: '¿Cómo lees la variable de entorno USERNAME?', o: ['$USERNAME', '%USERNAME%', '$env:USERNAME', 'Get-Env USERNAME'], a: 2, w: '%USERNAME% es la sintaxis de cmd.exe.' },
  ] });

M({ id: 'objetos', n: '8', title: 'Trabajar con objetos y datos', en: 'Working with Objects and Data',
  sum: 'Propiedades y métodos, objetos personalizados, propiedades calculadas, CSV, JSON y análisis de datos.',
  lessons: [
    { t: 'Propiedades y métodos', b: R`<p>Cada objeto tiene <strong>propiedades</strong> (datos: <code>$p.Id</code>, <code>$p.Name</code>) y <strong>métodos</strong> (acciones: <code>$p.Kill()</code>, <code>"texto".ToUpper()</code>). <code>Get-Member</code> te dice cuáles hay.</p><p>Si aplicas una propiedad a una colección, PowerShell la obtiene de cada elemento: <code>(Get-Process).Name</code>.</p>`,
      c: R`$p = Get-Process pwsh
$p.Id
$p.StartTime
"powershell".ToUpper()
(Get-Service).Count`, k: 'Propiedades = datos; métodos = acciones con paréntesis.' },
    { t: 'Objetos personalizados', b: R`<p><code>[PSCustomObject]@{ … }</code> crea un objeto con las propiedades que quieras. Es la forma recomendada de devolver datos estructurados desde funciones y scripts: se ordenan, filtran y exportan como cualquier otro objeto.</p><p><code>Add-Member</code> añade propiedades a un objeto existente.</p>`,
      c: R`$servidor = [PSCustomObject]@{
  Nombre  = "SRV-WEB01"
  Sistema = "Windows Server 2022"
  RAM_GB  = 16
}
$servidor
$servidor.RAM_GB * 2`, k: '[PSCustomObject] convierte datos sueltos en objetos de verdad.' },
    { t: 'Propiedades calculadas', b: R`<p>Con <code>Select-Object</code> puedes crear columnas nuevas a partir de una expresión, usando una tabla hash con <code>Name</code> (o <code>n</code>) y <code>Expression</code> (o <code>e</code>):</p><p><code>@{Name = "MB"; Expression = { [math]::Round($_.WS / 1MB, 1) }}</code></p><p>Fíjate en los sufijos <code>KB</code>, <code>MB</code> y <code>GB</code>: PowerShell los entiende como números.</p>`,
      c: R`Get-Process | Sort-Object WS -Descending |
  Select-Object -First 5 Name, @{Name = "MB"; Expression = { [math]::Round($_.WS / 1MB, 1) }}`, k: 'Name + Expression = una columna calculada.' },
    { t: 'CSV: Import-Csv y Export-Csv', b: R`<p><code>Import-Csv</code> convierte cada fila de un CSV en un objeto cuyas propiedades son las columnas. <code>Export-Csv</code> hace lo contrario.</p><p>Ojo: los valores importados son <em>texto</em>. Para ordenar numéricamente convierte con <code>[int]</code> en una propiedad calculada o en el bloque de <code>Sort-Object</code>.</p>`,
      c: R`$empleados = Import-Csv ~\Documents\empleados.csv
$empleados | Where-Object Departamento -eq IT
$empleados | Sort-Object { [int]$_.Salario } -Descending | Select-Object -First 2`, k: 'Import-Csv: filas → objetos. Los valores llegan como texto.' },
    { t: 'JSON: ConvertTo-Json y ConvertFrom-Json', b: R`<p>JSON es el formato habitual de las API web y de muchos archivos de configuración. <code>ConvertTo-Json</code> serializa objetos y <code>ConvertFrom-Json</code> los reconstruye.</p><p><code>ConvertTo-Json</code> solo recorre 2 niveles de profundidad por defecto; con objetos anidados usa <code>-Depth</code>.</p>`,
      c: R`$config = @{ Servidor = "SRV-SQL01"; Puerto = 1433; Opciones = @{ Cifrado = $true } }
$json = $config | ConvertTo-Json
$json
($json | ConvertFrom-Json).Opciones.Cifrado`, k: 'ConvertTo-Json -Depth para objetos anidados.' },
    { t: 'Agrupar, medir y comparar', b: R`<ul><li><code>Group-Object</code> agrupa por una propiedad y cuenta cada grupo.</li><li><code>Measure-Object -Property X -Sum -Average -Maximum</code> calcula estadísticas.</li><li><code>Compare-Object</code> muestra diferencias entre dos listas (<code>=&gt;</code> solo en la segunda, <code>&lt;=</code> solo en la primera).</li></ul>`,
      c: R`$e = Import-Csv ~\Documents\empleados.csv
$e | Group-Object Departamento
$e | Measure-Object -Property Edad -Average -Maximum
Compare-Object -ReferenceObject "a","b","c" -DifferenceObject "b","c","d"`, k: 'Pocos cmdlets responden a muchas preguntas sobre tus datos.' },
  ],
  tasks: [
    { t: R`Importa <code>~\Documents\empleados.csv</code> y muestra solo los empleados del departamento <code>IT</code>.`, h: 'Import-Csv … | Where-Object Departamento -eq IT', s: R`Import-Csv ~\Documents\empleados.csv | Where-Object Departamento -eq IT`, ok: (r, q) => r.out.length === 3 && r.out.every(o => q.getMember(o, 'Departamento') === 'IT') },
    { t: R`Calcula el salario medio de <code>empleados.csv</code>.`, h: 'Measure-Object -Property Salario -Average', s: R`Import-Csv ~\Documents\empleados.csv | Measure-Object -Property Salario -Average`, ok: (r, q) => r.out.some(o => { const v = typeof o === 'number' ? o : q.getMember(o, 'Average'); return typeof v === 'number' && Math.abs(v - 37833.33) < 1; }) },
    { t: R`Crea un objeto <code>[PSCustomObject]</code> con las propiedades <code>Nombre</code>, <code>Sistema</code> y <code>Version</code> de un servidor y conviértelo a JSON.`, h: R`[PSCustomObject]@{ ... } | ConvertTo-Json`, s: R`[PSCustomObject]@{ Nombre = "SRV-WEB01"; Sistema = "Windows Server"; Version = 2022 } | ConvertTo-Json`, ok: r => used(r, 'ConvertTo-Json') && r.out.some(o => str(o) && /"Nombre"/.test(o) && /"Sistema"/.test(o) && /"Version"/.test(o)) },
    { t: R`Exporta el nombre y el estado de los servicios detenidos a <code>C:\Users\alumno\detenidos.csv</code>.`, h: 'Get-Service | Where-Object … | Select-Object Name, Status | Export-Csv …', s: R`Get-Service | Where-Object Status -eq Stopped | Select-Object Name, Status | Export-Csv C:\Users\alumno\detenidos.csv`, ok: (r, q) => { const f = q.file('C:\\Users\\alumno\\detenidos.csv'); return !!f && /"Name"/.test(f.content) && /Stopped/.test(f.content) && !/Running/.test(f.content); } },
  ],
  quiz: [
    { q: '¿Qué obtienes al usar Import-Csv?', o: ['Una sola cadena con todo el archivo', 'Un objeto por fila, con una propiedad por columna', 'Una tabla hash', 'Un archivo XML'], a: 1, w: 'Por eso puedes filtrar con Where-Object como con cualquier otro objeto.' },
    { q: '¿Cómo se define una propiedad calculada en Select-Object?', o: ['@{Name = "X"; Expression = { … }}', '[Calc]"X"', '-Calculate X', '$_.X = …'], a: 0, w: 'Name (o n) y Expression (o e).' },
    { q: '¿Qué escribe ConvertTo-Json si tu objeto tiene 4 niveles de anidación y no indicas -Depth?', o: ['Todos los niveles', 'Solo 2 niveles; el resto como texto', 'Un error siempre', 'Nada'], a: 1, w: 'La profundidad predeterminada es 2.' },
    { q: '(Get-Process).Name devuelve…', o: ['Un error, Name no existe en arrays', 'Los nombres de todos los procesos', 'Solo el primer nombre', 'El número de procesos'], a: 1, w: 'Es la enumeración de miembros: PowerShell lee la propiedad de cada elemento.' },
  ] });

M({ id: 'remoting', n: '9', title: 'PowerShell Remoting', en: 'PowerShell Remoting',
  sum: 'Administra otros equipos: WinRM, sesiones interactivas, Invoke-Command, sesiones persistentes y SSH.',
  lessons: [
    { t: 'Cómo funciona el remoting', b: R`<p>PowerShell Remoting ejecuta comandos en otros equipos usando <strong>WS-Management</strong> (servicio WinRM, puertos 5985 HTTP y 5986 HTTPS). En PowerShell 7 también puede usar <strong>SSH</strong>.</p><p>En Windows Server viene activado; en Windows cliente se activa con <code>Enable-PSRemoting</code> como administrador. <code>Test-WSMan</code> comprueba si un equipo responde.</p><p>Los resultados vuelven <em>serializados</em>: son copias con las propiedades, pero sin los métodos del objeto original.</p>`,
      c: R`Test-WSMan SRV-WEB01`, k: 'WinRM escucha en 5985/5986; SSH en el 22.' },
    { t: 'Sesión interactiva: Enter-PSSession', b: R`<p><code>Enter-PSSession</code> abre una consola en el equipo remoto. El símbolo del sistema cambia a <code>[SRV-WEB01]: PS …&gt;</code> para recordarte dónde estás. Sal con <code>Exit-PSSession</code> (o <code>exit</code>).</p><p>Es ideal para investigar un problema en un solo servidor.</p>`,
      c: R`Enter-PSSession -ComputerName SRV-WEB01`, k: 'Enter-PSSession = uno a uno, interactivo.' },
    { t: 'Uno a muchos: Invoke-Command', b: R`<p><code>Invoke-Command</code> ejecuta un bloque de script en uno o muchos equipos a la vez (por defecto, hasta 32 en paralelo). Cada resultado incluye la propiedad <code>PSComputerName</code> para saber de dónde viene.</p><p>Puedes leer la lista de equipos de un archivo: <code>-ComputerName (Get-Content servidores.txt)</code>.</p>`,
      c: R`Invoke-Command -ComputerName SRV-WEB01, SRV-SQL01, SRV-DC01 -ScriptBlock {
  Get-Service WinRM
}`, k: 'Invoke-Command = uno a muchos, ideal para automatizar.' },
    { t: 'Sesiones persistentes', b: R`<p>Cada <code>Invoke-Command -ComputerName</code> abre y cierra una conexión. Con <code>New-PSSession</code> creas una sesión que se mantiene: las variables sobreviven entre llamadas y te ahorras reconectar.</p><p>Úsala con <code>-Session</code> y ciérrala con <code>Remove-PSSession</code> cuando termines.</p>`,
      c: R`$s = New-PSSession -ComputerName SRV-WEB01
Invoke-Command -Session $s -ScriptBlock { $inicio = Get-Date }
Invoke-Command -Session $s -ScriptBlock { "La sesión recuerda: $inicio" }
Remove-PSSession $s`, k: 'New-PSSession conserva el estado entre comandos.' },
    { t: 'Pasar datos al equipo remoto', b: R`<p>El bloque de script se ejecuta en otro equipo y no ve tus variables locales. Dos formas de enviarlas:</p><ul><li><code>$using:variable</code> dentro del bloque.</li><li><code>-ArgumentList</code> junto con un bloque <code>param()</code>.</li></ul>`,
      c: R`$servicio = "W3SVC"
Invoke-Command -ComputerName SRV-WEB01 -ScriptBlock { Get-Service $using:servicio }
Invoke-Command -ComputerName SRV-WEB01 -ScriptBlock { param($n) Get-Service $n } -ArgumentList "WAS"`, k: '$using: lleva una variable local al bloque remoto.' },
    { t: 'Novedades en PowerShell 7', b: R`<p>En PowerShell 7, <code>Get-Service</code> y <code>Get-Process</code> ya no tienen <code>-ComputerName</code>: usa <code>Invoke-Command</code>, que es más eficaz y seguro.</p><p>Para equipos Linux o sin WinRM, el remoting por SSH usa <code>-HostName</code> en lugar de <code>-ComputerName</code>: <code>Enter-PSSession -HostName srv-linux -UserName admin</code>.</p>`,
      c: R`Get-Service -ComputerName SRV-WEB01`, k: 'En PowerShell 7, para consultar equipos remotos: Invoke-Command.' },
  ],
  tasks: [
    { t: R`Comprueba con <code>Test-WSMan</code> que <code>SRV-SQL01</code> acepta conexiones remotas.`, h: 'Test-WSMan SRV-SQL01', s: R`Test-WSMan SRV-SQL01`, ok: r => used(r, 'Test-WSMan') && has(r, /srv-sql01/i) && !r.error },
    { t: R`Con un solo comando, obtén <code>$env:COMPUTERNAME</code> en los tres servidores de <code>~\Documents\servidores.txt</code>.`, h: R`Invoke-Command -ComputerName (Get-Content …) -ScriptBlock { … }`, s: R`Invoke-Command -ComputerName (Get-Content ~\Documents\servidores.txt) -ScriptBlock { $env:COMPUTERNAME }`, ok: (r, q) => used(r, 'Invoke-Command') && ['SRV-WEB01', 'SRV-SQL01', 'SRV-DC01'].every(n => r.out.some(o => q.toStr(o).toUpperCase() === n)) },
    { t: R`Abre una sesión persistente con <code>SRV-WEB01</code> en <code>$s</code>, guarda <code>$x = 42</code> en ella y recupéralo en una segunda llamada.`, h: R`New-PSSession y dos Invoke-Command -Session $s.`, s: R`$s = New-PSSession -ComputerName SRV-WEB01
Invoke-Command -Session $s -ScriptBlock { $x = 42 }
Invoke-Command -Session $s -ScriptBlock { $x }`, ok: (r, q) => q.sessions().length > 0 && has(r, /-session/i) && r.out.includes(42) },
    { t: R`Comprueba si el servicio <code>W3SVC</code> está en marcha en <code>SRV-WEB01</code> (recuerda que en PowerShell 7 <code>Get-Service</code> no tiene <code>-ComputerName</code>).`, h: 'Invoke-Command con Get-Service W3SVC dentro del bloque.', s: R`Invoke-Command -ComputerName SRV-WEB01 -ScriptBlock { Get-Service W3SVC }`, ok: (r, q) => r.out.some(o => q.getMember(o, 'Name') === 'W3SVC' && q.getMember(o, 'PSComputerName') === 'SRV-WEB01') },
  ],
  quiz: [
    { q: '¿Qué protocolo usa por defecto el remoting de Windows PowerShell?', o: ['RDP', 'WS-Management (WinRM)', 'SMB', 'Telnet'], a: 1, w: 'PowerShell 7 añade SSH como alternativa.' },
    { q: '¿Para qué es más adecuado Enter-PSSession?', o: ['Para ejecutar un script en 100 servidores', 'Para trabajar de forma interactiva en un equipo', 'Para programar tareas', 'Para copiar archivos'], a: 1, w: 'Para muchos equipos, Invoke-Command.' },
    { q: '¿Qué propiedad añade Invoke-Command a los resultados?', o: ['RemoteHost', 'PSComputerName', 'ServerName', 'Origin'], a: 1, w: 'Así distingues de qué equipo viene cada objeto.' },
    { q: '¿Cómo usas una variable local $ruta dentro de un bloque remoto?', o: ['$global:ruta', '$remote:ruta', '$using:ruta', '$env:ruta'], a: 2, w: 'También puedes usar -ArgumentList con param().' },
  ] });

M({ id: 'automatizacion', n: '10', title: 'Automatización con PowerShell', en: 'PowerShell Automation',
  sum: 'Scripts reutilizables, trabajos en segundo plano, tareas programadas, módulos y tu perfil.',
  lessons: [
    { t: 'De comandos sueltos a scripts reutilizables', b: R`<p>Un buen script de automatización tiene parámetros en lugar de valores fijos, admite <code>-WhatIf</code> si cambia cosas, informa con <code>Write-Verbose</code> y maneja errores con <code>try/catch</code>.</p><p>Mira el script de copia de seguridad del equipo del simulador.</p>`,
      c: R`Get-Content C:\Scripts\backup.ps1`, k: 'Parámetros, -WhatIf, Write-Verbose y try/catch: la base de un script profesional.' },
    { t: 'Trabajos en segundo plano', b: R`<p><code>Start-Job</code> ejecuta un bloque de script en segundo plano y te devuelve la consola al instante. Sigue su estado con <code>Get-Job</code> y recoge los resultados con <code>Receive-Job</code> (añade <code>-Keep</code> para no borrarlos del trabajo).</p><p>El trabajo corre en otro proceso: no ve tus variables, salvo con <code>$using:</code>.</p>`,
      c: R`$j = Start-Job -ScriptBlock { (Get-ChildItem C:\Windows -Recurse).Count }
Get-Job
Wait-Job $j | Receive-Job`, k: 'Start-Job → Get-Job → Receive-Job.' },
    { t: 'Tareas programadas', b: R`<p>Para que un script se ejecute solo, crea una tarea programada en tres pasos: una <strong>acción</strong> (qué ejecutar), un <strong>desencadenador</strong> (cuándo) y el <strong>registro</strong> de la tarea.</p>`,
      c: R`$accion = New-ScheduledTaskAction -Execute "pwsh.exe" -Argument "-File C:\Scripts\backup.ps1"
$cuando = New-ScheduledTaskTrigger -Daily -At 3am
Register-ScheduledTask -TaskName "Backup diario" -Action $accion -Trigger $cuando
Get-ScheduledTask -TaskName "Backup diario"`, k: 'Acción + desencadenador + Register-ScheduledTask.' },
    { t: 'Módulos', b: R`<p>Un <strong>módulo</strong> es un paquete de comandos. PowerShell carga automáticamente el módulo de un cmdlet la primera vez que lo usas.</p><ul><li><code>Get-Module</code>: módulos cargados; <code>-ListAvailable</code>: instalados.</li><li><code>Find-Module</code> busca en la Galería de PowerShell (PSGallery).</li><li><code>Install-Module -Scope CurrentUser</code> instala sin permisos de administrador.</li></ul>`,
      c: R`Get-Module
Find-Module ImportExcel`, k: 'PSGallery tiene miles de módulos: no reinventes la rueda.' },
    { t: 'El perfil de PowerShell', b: R`<p>El <strong>perfil</strong> es un script que se ejecuta cada vez que abres PowerShell. Su ruta está en <code>$PROFILE</code>. Sirve para definir alias, funciones y módulos que siempre quieres tener a mano.</p>`,
      c: R`$PROFILE
Get-Content $PROFILE`, k: 'Personaliza tu entorno en $PROFILE.' },
    { t: 'Buenas prácticas', b: R`<ul><li>Usa nombres completos de cmdlets y parámetros en scripts.</li><li>Nombra tus funciones con verbos aprobados.</li><li>No guardes contraseñas en texto plano: usa <code>Get-Credential</code> o un almacén de secretos.</li><li>Prueba con <code>-WhatIf</code> y en un entorno de pruebas antes de producción.</li><li>Guarda tus scripts en control de versiones (Git).</li></ul>`,
      c: R`Get-Verb | Where-Object Verb -like "Re*"`, k: 'Automatizar también es hacerlo de forma segura y mantenible.' },
  ],
  tasks: [
    { t: R`Lanza un trabajo en segundo plano que cuente los archivos de <code>C:\Windows</code> (con <code>-Recurse</code>) y recoge su resultado.`, h: 'Start-Job, después Wait-Job y Receive-Job.', s: R`Start-Job { (Get-ChildItem C:\Windows -Recurse).Count } | Wait-Job | Receive-Job`, ok: r => used(r, 'Receive-Job') && r.out.some(o => typeof o === 'number' && o > 0) },
    { t: R`Programa la tarea <code>Backup diario</code> para que ejecute <code>C:\Scripts\backup.ps1</code> cada día a las 3:00.`, h: 'New-ScheduledTaskAction, New-ScheduledTaskTrigger -Daily -At 3am y Register-ScheduledTask.', s: R`$accion = New-ScheduledTaskAction -Execute "pwsh.exe" -Argument "-File C:\Scripts\backup.ps1"
$cuando = New-ScheduledTaskTrigger -Daily -At 3am
Register-ScheduledTask -TaskName "Backup diario" -Action $accion -Trigger $cuando`, ok: (r, q) => q.tasks().some(t => /^backup diario$/i.test(t.TaskName) && (t.__triggers || []).some(x => x.Kind === 'Daily') && (t.__actions || []).some(a => /backup\.ps1/i.test(String(a.Arguments)))) },
    { t: R`Ejecuta ahora la tarea <code>Backup diario</code> y comprueba que se creó la carpeta <code>C:\Backup</code>.`, h: 'Start-ScheduledTask y después Test-Path o Get-ChildItem C:\\Backup.', s: R`Start-ScheduledTask -TaskName "Backup diario"
Get-ChildItem C:\Backup`, ok: (r, q) => !!q.dir('C:\\Backup') },
    { t: R`Busca el módulo <code>ImportExcel</code> en la Galería e instálalo solo para tu usuario.`, h: 'Install-Module … -Scope CurrentUser', s: R`Install-Module ImportExcel -Scope CurrentUser`, ok: (r, q) => q.installed('ImportExcel') },
  ],
  quiz: [
    { q: '¿Qué cmdlet recoge los resultados de un trabajo en segundo plano?', o: ['Get-Job', 'Receive-Job', 'Wait-Job', 'Start-Job'], a: 1, w: 'Get-Job muestra el estado; Receive-Job, los datos.' },
    { q: '¿Qué necesitas para registrar una tarea programada?', o: ['Solo el nombre', 'Una acción y un desencadenador', 'Un módulo de la galería', 'Un trabajo en segundo plano'], a: 1, w: 'New-ScheduledTaskAction + New-ScheduledTaskTrigger.' },
    { q: '¿Qué variable contiene la ruta de tu perfil?', o: ['$HOME', '$PROFILE', '$PSHOME', '$env:PROFILE'], a: 1, w: '$PSHOME es la carpeta de instalación de PowerShell.' },
    { q: 'Install-Module -Scope CurrentUser…', o: ['Requiere ser administrador', 'Instala solo para tu usuario, sin permisos de administrador', 'Instala para todos los usuarios', 'Solo funciona en Linux'], a: 1, w: 'AllUsers sí requiere privilegios elevados.' },
  ] });

M({ id: 'powershell-7', n: '11', title: 'PowerShell 7', en: 'PowerShell 7',
  sum: 'Qué aporta la versión moderna: nuevos operadores, paralelismo, mejores errores y diferencias con 5.1.',
  lessons: [
    { t: 'Por qué PowerShell 7', b: R`<ul><li><strong>Multiplataforma</strong>: Windows, macOS y Linux.</li><li>Basado en <strong>.NET moderno</strong>: más rápido y con nuevas funciones cada año.</li><li>Versiones <strong>LTS</strong> (soporte largo) y versiones estables intermedias.</li><li>Convive con Windows PowerShell 5.1.</li></ul><p>En Windows se instala, por ejemplo, con <code>winget install --id Microsoft.PowerShell</code>.</p>`,
      c: R`winget search powershell
pwsh -v`, k: 'PowerShell 7 es el presente y el futuro; 5.1 solo recibe correcciones.' },
    { t: 'Operadores nuevos', b: R`<ul><li><strong>Ternario</strong>: <code>$cond ? "sí" : "no"</code></li><li><strong>Fusión de nulos</strong>: <code>$valor ?? "por defecto"</code> y <code>$x ??= 5</code> (asigna solo si es nulo).</li><li><strong>Cadenas de canalización</strong>: <code>cmd1 &amp;&amp; cmd2</code> ejecuta cmd2 si cmd1 tuvo éxito; <code>cmd1 || cmd2</code>, si falló.</li></ul><p>Ojo: <code>&amp;&amp;</code> y <code>||</code> miran si el comando <em>tuvo éxito</em> (<code>$?</code>), no si devolvió True o False.</p>`,
      c: R`$n = 7
$n % 2 -eq 0 ? "Par" : "Impar"
$config = $null
$config ?? "valores por defecto"
Get-Item C:\Windows && "La carpeta existe"`, k: '? :, ??, ??=, && y || simplifican mucho código.' },
    { t: 'ForEach-Object -Parallel', b: R`<p>Con <code>-Parallel</code>, cada objeto se procesa en su propio hilo (5 a la vez por defecto, ajustable con <code>-ThrottleLimit</code>). Acelera tareas lentas como consultar muchos servidores.</p><p>Cada hilo es independiente: para usar variables externas necesitas <code>$using:</code>. En el simulador se ejecutan en orden, pero el resultado es el mismo.</p>`,
      c: R`$puerto = 443
"SRV-WEB01", "SRV-SQL01", "SRV-DC01" | ForEach-Object -Parallel {
  "$_ → comprobando el puerto $using:puerto"
} -ThrottleLimit 3`, k: '-Parallel para tareas lentas e independientes.' },
    { t: 'Errores más claros', b: R`<p>PowerShell 7 muestra los errores en una vista compacta (<em>ConciseView</em>) con el comando que falló y el mensaje. Cuando necesitas más, <code>Get-Error</code> enseña todos los detalles del último error.</p>`,
      c: R`Get-ChildItem C:\NoExiste
Get-Error`, k: 'Get-Error es la lupa para depurar.' },
    { t: 'Diferencias con Windows PowerShell 5.1', b: R`<ul><li><code>Get-WmiObject</code> desaparece: usa <code>Get-CimInstance</code>.</li><li><code>Get-EventLog</code> desaparece: usa <code>Get-WinEvent</code>.</li><li><code>Get-Service</code> y <code>Get-Process</code> pierden <code>-ComputerName</code>: usa <code>Invoke-Command</code>.</li><li>La mayoría de módulos de Windows funcionan; los que no, se pueden cargar con la capa de compatibilidad (<code>Import-Module -UseWindowsPowerShell</code>).</li></ul>`,
      c: R`Get-WmiObject Win32_BIOS
Get-CimInstance Win32_BIOS`, k: 'WMI → CIM; EventLog → WinEvent; -ComputerName → Invoke-Command.' },
    { t: 'Siguientes pasos', b: R`<p>Ya conoces los fundamentos. Para seguir avanzando:</p><ul><li>Automatiza una tarea real que hagas cada semana.</li><li>Aprende Pester para probar tus scripts y PSScriptAnalyzer para revisarlos.</li><li>Lee la documentación oficial en <a href="https://learn.microsoft.com/powershell/" target="_blank" rel="noopener">learn.microsoft.com/powershell</a>.</li></ul>`,
      c: R`Find-Module Pester, PSScriptAnalyzer`, k: 'La mejor práctica es la práctica: automatiza algo pequeño cada día.' },
  ],
  tasks: [
    { t: R`Con el operador ternario, muestra <code>Par</code> o <code>Impar</code> según el valor de <code>$n = 7</code>.`, h: R`$n % 2 -eq 0 ? "Par" : "Impar"`, s: R`$n = 7
$n % 2 -eq 0 ? "Par" : "Impar"`, ok: r => has(r, /\?[^?]*:/) && outStr(r, /^impar$/i) },
    { t: R`Usa <code>??</code> para mostrar <code>sin valor</code> cuando la variable <code>$config</code> es <code>$null</code>.`, h: R`$config = $null; $config ?? "sin valor"`, s: R`$config = $null
$config ?? "sin valor"`, ok: r => has(r, /\?\?/) && outStr(r, /sin valor/i) },
    { t: R`Copia <code>~\Documents\notas.txt</code> a <code>~\Documents\notas.bak</code> y, solo si funciona, muestra <code>Copia OK</code> usando <code>&amp;&amp;</code>.`, h: R`Copy-Item origen destino && "Copia OK"`, s: R`Copy-Item ~\Documents\notas.txt ~\Documents\notas.bak && "Copia OK"`, ok: (r, q) => has(r, /&&/) && !!q.file('C:\\Users\\alumno\\Documents\\notas.bak') && outStr(r, /copia ok/i) },
    { t: R`Haz ping en paralelo a los tres servidores con <code>ForEach-Object -Parallel</code> y <code>Test-Connection -Quiet</code>.`, h: R`"SRV-WEB01","SRV-SQL01","SRV-DC01" | ForEach-Object -Parallel { Test-Connection $_ -Quiet }`, s: R`"SRV-WEB01", "SRV-SQL01", "SRV-DC01" | ForEach-Object -Parallel { Test-Connection $_ -Quiet -Count 1 }`, ok: r => has(r, /-parallel/i) && r.out.filter(o => o === true).length === 3 },
  ],
  quiz: [
    { q: '¿Qué devuelve $null ?? "x"?', o: ['$null', '"x"', 'True', 'Un error'], a: 1, w: '?? devuelve el lado derecho cuando el izquierdo es nulo.' },
    { q: 'En cmd1 && cmd2, cmd2 se ejecuta si…', o: ['cmd1 devolvió True', 'cmd1 terminó con éxito ($? es True)', 'cmd1 falló', 'Siempre'], a: 1, w: 'Test-Path que devuelve False también «tiene éxito».' },
    { q: '¿Qué cmdlet sustituye a Get-WmiObject en PowerShell 7?', o: ['Get-WMI', 'Get-CimInstance', 'Invoke-Wmi', 'Get-ComputerInfo'], a: 1, w: 'CIM es el estándar moderno y funciona sobre WS-Man.' },
    { q: '¿Puedes tener PowerShell 7 y Windows PowerShell 5.1 en el mismo equipo?', o: ['No, se sustituyen', 'Sí, conviven lado a lado', 'Solo en Windows Server', 'Solo con una máquina virtual'], a: 1, w: 'pwsh.exe y powershell.exe son programas distintos.' },
  ] });
