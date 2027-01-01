//! Listens to the default output device. On Windows, opening an input stream on an output device gives a
//! loopback copy of what is being played.

use crate::{Detector, Frame};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, Sample, SizedSample};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::Arc;
use std::time::Duration;

/// Listening lasts as long as this value does.
pub struct Listener {
    alive: Arc<AtomicBool>,
}

impl Drop for Listener {
    fn drop(&mut self) {
        self.alive.store(false, Ordering::Relaxed);
    }
}

type Callback = Box<dyn FnMut(Frame) + Send>;

impl Listener {
    pub fn start(mut on_frame: impl FnMut(Frame) + Send + 'static) -> Result<Self, String> {
        let alive = Arc::new(AtomicBool::new(true));
        let (ready, started) = channel();
        let (frames, incoming) = channel::<Frame>();
        std::thread::spawn(move || {
            for frame in incoming {
                on_frame(frame);
            }
        });
        let flag = alive.clone();
        // The stream has to live on one thread, so it gets its own.
        std::thread::spawn(move || hold(flag, frames, ready));
        started.recv_timeout(Duration::from_secs(3)).map_err(|_| "audio did not start".to_string())??;
        Ok(Self { alive })
    }
}

fn hold(alive: Arc<AtomicBool>, frames: Sender<Frame>, ready: Sender<Result<(), String>>) {
    let mut first = Some(ready);
    while alive.load(Ordering::Relaxed) {
        let host = cpal::default_host();
        let failed = Arc::new(AtomicBool::new(false));
        let opened = open(&host, frames.clone(), failed.clone());
        if let Some(ready) = first.take() {
            let _ = ready.send(opened.as_ref().map(|_| ()).map_err(Clone::clone));
            if opened.is_err() {
                return;
            }
        }
        if let Ok((_stream, id)) = opened {
            // Start again if the stream fails or the user switches to other speakers or headphones.
            while alive.load(Ordering::Relaxed) && !failed.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_millis(400));
                if host.default_output_device().and_then(|d| d.id().ok()) != id {
                    break;
                }
            }
        }
        std::thread::sleep(Duration::from_millis(400));
    }
}

fn open(host: &cpal::Host, frames: Sender<Frame>, failed: Arc<AtomicBool>) -> Result<(cpal::Stream, Option<cpal::DeviceId>), String> {
    let device = host.default_output_device().ok_or("no audio output")?;
    let supported = device.default_output_config().map_err(|e| e.to_string())?;
    let format = supported.sample_format();
    let config = supported.config();
    let callback: Callback = Box::new(move |f| {
        let _ = frames.send(f);
    });
    let stream = match format {
        cpal::SampleFormat::F32 => build::<f32>(&device, config, callback, failed),
        cpal::SampleFormat::I16 => build::<i16>(&device, config, callback, failed),
        cpal::SampleFormat::I32 => build::<i32>(&device, config, callback, failed),
        other => Err(format!("unsupported sample format {other}")),
    }?;
    stream.play().map_err(|e| e.to_string())?;
    Ok((stream, device.id().ok()))
}

fn build<T>(device: &cpal::Device, config: cpal::StreamConfig, mut send: Callback, failed: Arc<AtomicBool>) -> Result<cpal::Stream, String>
where
    T: SizedSample,
    f32: FromSample<T>,
{
    let channels = usize::from(config.channels).max(1);
    let mut detector = Detector::new(config.sample_rate);
    device
        .build_input_stream(
            config,
            move |data: &[T], _: &cpal::InputCallbackInfo| {
                for frame in data.chunks_exact(channels) {
                    let mono = frame.iter().map(|s| f32::from_sample(*s)).sum::<f32>() / channels as f32;
                    if let Some(result) = detector.push(mono) {
                        send(result);
                    }
                }
            },
            move |_| failed.store(true, Ordering::Relaxed),
            None,
        )
        .map_err(|e| e.to_string())
}
