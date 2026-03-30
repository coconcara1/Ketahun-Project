const watersheds = [
  {
    id: "ws-ketahun",
    code: "KTH-001",
    name: "Ketahun Watershed",
    basin_name: "Ketahun River",
    province: "Bengkulu",
    island: "Sumatra",
    status: "pilot",
    summary: "Initial pilot watershed for the national public river platform."
  }
];

const riverSegments = [
  {
    id: "seg-kth-main-01",
    watershed_id: "ws-ketahun",
    name: "Ketahun Main Stem",
    segment_order: 1,
    type: "river",
    status: "mapped"
  },
  {
    id: "seg-kth-trib-01",
    watershed_id: "ws-ketahun",
    name: "Upper Tributary Prototype",
    segment_order: 2,
    type: "tributary",
    status: "draft"
  }
];

const stations = [
  {
    id: "st-kth-001",
    watershed_id: "ws-ketahun",
    name: "Ketahun Monitoring Station A",
    category: "surface-water",
    parameter_focus: "flow and quality",
    status: "candidate"
  },
  {
    id: "st-kth-002",
    watershed_id: "ws-ketahun",
    name: "Ketahun Monitoring Station B",
    category: "surface-water",
    parameter_focus: "quality",
    status: "planned"
  }
];

module.exports = {
  watersheds,
  riverSegments,
  stations
};
