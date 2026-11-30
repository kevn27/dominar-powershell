# Dominar PowerShell

App interactiva en español para aprender PowerShell desde cero. Cada lección trae su explicación, ejercicios y una consola simulada en el navegador donde practicas los comandos sin instalar nada.

**[Abrir la app →](https://kevn27.github.io/dominar-powershell/)**

## Cómo usarla

Úsala en línea en <https://kevn27.github.io/dominar-powershell/>, sin instalar nada.

También puedes descargar el repositorio y abrir `index.html` en el navegador. No necesita servidor ni compilación.

Si prefieres servirla en local:

```bash
python3 -m http.server 8000
```

Después entra en <http://localhost:8000>.

## Archivos

| Archivo | Qué contiene |
| --- | --- |
| `index.html` | Interfaz: temario, lección, consola, progreso y cuestionarios. |
| `motor.js` | Motor del simulador de PowerShell: lexer, parser e intérprete de cmdlets. |
| `temario.js` | Contenido del curso: módulos, lecciones, ejemplos y tareas. |

## Temario

0. Introducción
1. Fundamentos de PowerShell
2. Trabajar con cmdlets
3. Técnicas básicas de scripting
4. Estructuras de control y lógica
5. Manejo de errores y diagnóstico
6. Funciones
7. El sistema de archivos y el registro
8. Trabajar con objetos y datos
9. PowerShell Remoting
10. Automatización con PowerShell
11. PowerShell 7

## Progreso

El progreso se guarda en el `localStorage` del navegador. Cuando la app se abre como artifact de Claude, además se sincroniza con tu cuenta y se activa el tutor integrado. Fuera de Claude esas dos funciones quedan desactivadas y el resto de la app funciona igual.
