export interface DemoPreset {
  id: string;
  index: string;
  label: string;
  routeHint: string;
  imageUrl: string;
  imageAlt: string;
  address: string;
  lat: number;
  lng: number;
  description: string;
  whyRouted: string;
  priorityLabel: string;
}

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: "city-pothole",
    index: "01",
    label: "City Pothole",
    routeHint: "City of Cumming",
    imageUrl: "/samples/pothole-cumming.jpg",
    imageAlt: "Deep asphalt pothole with exposed gravel along a Cumming city curb",
    address: "215 Dahlonega St, Cumming, GA 30040",
    lat: 34.2095,
    lng: -84.1398,
    description:
      "Deep pothole in the eastbound right lane near the brick curb. Exposed gravel sub-base poses a tire and cyclist hazard.",
    whyRouted:
      "This pin sits on a public street maintained by the City of Cumming Public Works team.",
    priorityLabel: "Safety Hazard",
  },
  {
    id: "hoa-gate",
    index: "02",
    label: "Broken Entry Gate",
    routeHint: "Neighborhood HOA",
    imageUrl: "/samples/hoa-gate-vickery.jpg",
    imageAlt: "Bent private subdivision vehicle entry gate arm beside a brick pillar",
    address: "Arden Greens at Windermere, Cumming, GA",
    lat: 34.1449,
    lng: -84.1352,
    description:
      "Private subdivision vehicle entry gate arm is bent and hanging off its hinge bracket beside the brick pillar.",
    whyRouted:
      "Private subdivision entrances are handled by your neighborhood HOA board and management office, not city street crews.",
    priorityLabel: "Urgent",
  },
  {
    id: "gdot-guardrail",
    index: "03",
    label: "Highway Guardrail",
    routeHint: "Georgia DOT",
    imageUrl: "/samples/gdot-guardrail-ga400.jpg",
    imageAlt: "Buckled metal guardrail and leaning pole along a GA-400 ramp shoulder",
    address: "GA-400 Southbound Exit 14 Ramp, Cumming, GA",
    lat: 34.188125,
    lng: -84.136116,
    description:
      "Buckled galvanized steel guardrail with tilted posts on the ramp shoulder next to a leaning aluminum light pole.",
    whyRouted:
      "Exit ramps and state highway shoulders belong to Georgia DOT rather than city or county crews.",
    priorityLabel: "Safety Hazard",
  },
  {
    id: "edge-drain",
    index: "04",
    label: "Curb Storm Drain",
    routeHint: "Boundary Review",
    imageUrl: "/samples/curb-drain-edge.jpg",
    imageAlt: "Cracked storm drain grate and concrete curb between a neighborhood apron and road",
    address: "Laurel Springs Border & County Road Edge, Cumming, GA",
    lat: 34.09675,
    lng: -84.15235,
    description:
      "Partially collapsed concrete curb and cracked storm drain grate straddling the subdivision apron and county road edge.",
    whyRouted:
      "Because this grate sits right on the seam between private and county pavement, it is held for a quick side-by-side boundary check.",
    priorityLabel: "Needs Review",
  },
];
