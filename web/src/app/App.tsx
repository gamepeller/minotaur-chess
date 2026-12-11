import { EngineRuntimeProvider } from '../engines/EngineControllers';
import { WorkbenchShell } from '../workspace/WorkbenchShell';

/**
 * Standalone Minotaur Chess browser workbench entry point.
 * Mounts headless engine controllers once above the dockable FlexLayout shell so
 * dragging, closing, or switching layouts never cancels searches or reloads WASM/ONNX.
 */
export function App() {
  return (
    <EngineRuntimeProvider>
      <WorkbenchShell />
    </EngineRuntimeProvider>
  );
}
