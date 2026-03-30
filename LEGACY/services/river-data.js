const { supabase } = require("./supabase");
const sampleData = require("../data/sample-data");

async function getWatersheds() {
  if (!supabase) {
    return sampleData.watersheds;
  }

  const { data, error } = await supabase
    .from("watersheds")
    .select("id, code, name, basin_name, province, island, status, summary")
    .order("name");

  if (error) {
    throw error;
  }

  return data;
}

async function getRiverSegments() {
  if (!supabase) {
    return sampleData.riverSegments;
  }

  const { data, error } = await supabase
    .from("river_segments")
    .select("id, watershed_id, name, segment_order, type, status")
    .order("segment_order");

  if (error) {
    throw error;
  }

  return data;
}

async function getStations() {
  if (!supabase) {
    return sampleData.stations;
  }

  const { data, error } = await supabase
    .from("monitoring_stations")
    .select("id, watershed_id, name, category, parameter_focus, status")
    .order("name");

  if (error) {
    throw error;
  }

  return data;
}

module.exports = {
  getWatersheds,
  getRiverSegments,
  getStations
};
