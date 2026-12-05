use std::ffi::OsString;

pub(super) fn args(passthrough: &[OsString], mut defaults: Vec<OsString>) -> Vec<OsString> {
    if !execution_command(passthrough) {
        defaults.extend_from_slice(passthrough);
        return defaults;
    }
    let mut configs = Vec::new();
    let before = crate::args::before_double_dash(passthrough);
    let mut args = before.iter();
    while let Some(arg) = args.next() {
        if arg == "-c" || arg == "--config" {
            configs.push(arg.clone());
            if let Some(value) = args.next() {
                configs.push(value.clone());
            }
        } else if arg.to_str().is_some_and(|arg| {
            arg.starts_with("--config=") || (arg.starts_with("-c") && arg.len() > 2)
        }) {
            configs.push(arg.clone());
        }
    }
    let mut result = before.to_vec();
    result.append(&mut defaults);
    result.extend(configs);
    result.extend_from_slice(&passthrough[before.len()..]);
    result
}

pub(super) fn execution_command(args: &[OsString]) -> bool {
    let mut args = args.iter();
    while let Some(arg) = args.next() {
        let Some(arg) = arg.to_str() else { return false };
        match arg {
            "--" => return false,
            "-c"
            | "--config"
            | "-m"
            | "--model"
            | "-p"
            | "--profile"
            | "-s"
            | "--sandbox"
            | "-a"
            | "--ask-for-approval"
            | "-C"
            | "--cd"
            | "-i"
            | "--image"
            | "--add-dir"
            | "--enable"
            | "--disable"
            | "--local-provider"
            | "--remote"
            | "--remote-auth-token-env" => {
                args.next();
            }
            value if value.starts_with('-') => {}
            command => return matches!(command, "exec" | "e" | "review" | "resume" | "fork"),
        }
    }
    false
}
