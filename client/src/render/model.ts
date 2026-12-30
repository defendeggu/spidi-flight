import type { AircraftSpec } from '@spidi-flight/shared';
import { AircraftModel } from './aircraftModel';
import { FleetModel } from './fleetModel';
import { JetModel } from './jetModels';
import { HelicopterModel } from './helicopter';

export type Model = AircraftModel | HelicopterModel | FleetModel;

const BIG = ['airliner', 'hornet', 'a400m'], JETS = ['tiger', 'f35', 'an225'];

/** The picture of an aircraft; `livery`: index in LIVERIES; `parked`: scenery, see Kit. */
export const createModel = (spec: AircraftSpec, livery = 0, parked = false): Model => (spec.rotor ? new HelicopterModel(spec) : BIG.includes(spec.id) ? new FleetModel(spec, parked) : JETS.includes(spec.id) ? new JetModel(spec, parked) : new AircraftModel(spec, livery, parked));
