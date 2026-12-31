// FoCT Virtual Labs: brings the R kernel, web/apps/code/runners/r-kernel.js, into the notebook. setup.py puts this file
// there as an extension. JupyterLab loads extensions in this form, that of webpack's module federation.
window._JUPYTERLAB ||= {};
window._JUPYTERLAB["foct-r-kernel"] = {
  init(shared) { this.shared = shared; },
  async get() {
    const services = await Object.values(this.shared["@jupyterlite/services"])[0].get();
    const { plugins } = await import("/apps/code/runners/r-kernel.js");
    return () => ({ __esModule: true, default: plugins(services()) });
  },
};
