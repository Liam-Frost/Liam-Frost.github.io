import argparse
import os
from urllib.parse import urlsplit


def configured_origin(name):
    value = os.environ.get(name, "").rstrip("/")
    try:
        url = urlsplit(value)
        if (
            url.scheme == "https"
            and url.hostname
            and not any(char.isspace() or ord(char) < 32 for char in value)
            and not any(char in value for char in "\\?#")
            and url.username is None
            and url.password is None
            and not (url.path or url.query or url.fragment)
            and (url.port is None or url.port == 443)
        ):
            return value
    except ValueError:
        pass
    raise ValueError(f"Set {name} to an HTTPS origin without a path, credentials, or query.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Validate GitHub Actions site origins.")
    parser.add_argument("names", nargs="+")
    try:
        for variable in parser.parse_args().names:
            configured_origin(variable)
    except ValueError as error:
        parser.exit(1, f"{error}\n")
