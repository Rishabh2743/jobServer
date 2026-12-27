export function createJobController(service) {
  return {
    create(req, res) {
      res.status(202).json(service.submit(req.body));
    },
    show(req, res) {
      res.json(service.getStatus(req.params.id));
    },
  };
}