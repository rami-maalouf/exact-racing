// sample wheel force using the simulation's gearbox and engine. the city
// guide can then forecast acceleration without a second engine model in js.
#![allow(dead_code)]
#[path = "../../logic/src/road_data.rs"]
mod road_data;
#[path = "../../logic/src/road.rs"]
mod road;

fn main() {
    use road_data::{G63, GT3, M3, TOURING};
    for (id, car) in [("gt3", GT3), ("touring", TOURING), ("m3", M3), ("g63", G63)] {
        let mut gear = 0;
        let mut shift = 0.;
        let mut pull = Vec::new();
        for n in 0..=(car.max_speed().ceil() as i32) * 2 {
            let v = n as f32 * 0.5;
            let next = car.gears_at(gear, v, 1., false);
            let force = car.engine(v, car.gears[next], 1.).1;
            if gear != next {
                gear = next;
                shift = car.shift;
            }
            let phase = shift / car.shift;
            let throttle = 1. - car.cut * 4. * phase * (1. - phase);
            pull.push((force * throttle * 1000.).round() as u32);
            shift = (shift - 0.5 / (force * throttle).max(0.1)).max(0.);
        }
        println!("{id} {pull:?}");
    }
}
