declare const worker: {
  fetch(request: Request, env: { KUHI_ORIGIN?: string }): Promise<Response>;
};

export default worker;
